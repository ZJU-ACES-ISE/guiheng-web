'use strict';

window.RegGaugeCarlaArchivePreview=(()=>{
  const requests=new Map();
  const applies=record=>RegGaugeTasks.localDemo&&record?.snapshot?.execution==='simulation';
  // The execution preview of local demo runs plays the project's CARLA recording for both dataset and simulation runs.
  const previewApplies=record=>RegGaugeTasks.localDemo&&['simulation','dataset'].includes(record?.snapshot?.execution);
  const names={baseline:'基线',perturb:'扰动'};
  const modes=['baseline','perturb'];
  const archiveDate=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'});
  const kindForUnit=unit=>Number(unit?.level)>0?'perturb':'baseline';
  const nameForUnit=unit=>names[kindForUnit(unit)];

  function clipsForJob(job,project){
    if(!job||job.projectId!==project||job.collectionStatus!=='ready'||
       typeof job.jobId!=='string'||!job.jobId)return {};
    const path='/api/v1/carla-jobs/'+encodeURIComponent(job.jobId)+'/video';
    const date=Number.isFinite(Date.parse(job.finishedAt))?archiveDate.format(new Date(job.finishedAt)):'';
    const clips={};
    for(const mode of modes){
      const pathWithRun=path+'?run='+mode;
      const videoUrl=job.videos?.[mode];
      const legacy=job.videoUrl;
      if(videoUrl===pathWithRun){
        clips[mode]={url:videoUrl,label:'CARLA '+names[mode]+'录像',date};
      }else if(job.mode===mode&&(legacy===path||legacy===pathWithRun)){
        clips[mode]={url:legacy,label:'CARLA '+names[mode]+'录像',date};
      }
    }
    return clips;
  }

  async function latest(api,project){
    const library={};
    for(let page=1;;page++){
      const history=await api.carlaJobs(project,page);
      for(const job of history.items){
        const clips=clipsForJob(job,project);
        library.baseline ||= clips.baseline;
        library.perturb ||= clips.perturb;
        if(clips.baseline&&clips.perturb)library.pair ||= clips;
        if(library.pair)return library;
      }
      if(!history.items.length||!(page*history.pageSize<history.total))return library;
    }
  }

  function load(record,{retry=false}={}){
    const live=window.RegGaugeLive,project=record.snapshot.projectId;
    if(!previewApplies(record)||!live?.projectRole||live.projectId!==project)return Promise.resolve({});
    const key=record.snapshot.runId;
    if(retry)requests.delete(key);
    if(!requests.has(key)){
      const request=latest(live.api,project).catch(error=>{
        if(requests.get(key)===request)requests.delete(key);
        throw error;
      });
      requests.set(key,request);
    }
    return requests.get(key);
  }

  function forUnit(library,unit,compare=false){
    const kind=kindForUnit(unit);
    const group=compare&&library?.pair?library.pair:library;
    const other=kind==='baseline'?'perturb':'baseline';
    return {
      // Fall back to the other recording when the project only archived one of them.
      primary:group?.[kind]||(compare?undefined:group?.[other]),
      alternate:compare?library?.pair?.[other]:undefined,
    };
  }
  function caption(clip){
    return clip.label+(clip.date?' · '+clip.date+' 归档':'')+' · 参考录像';
  }

  // Keyframe screenshots of the project's latest collected CARLA job replace the demo road picture in local demo runs.
  // Live screenshots taken during that job come first, then frames derived from its recordings. Each frame is shown as
  // soon as it has downloaded (two at a time over slow links); a labelled placeholder shows until the first arrives.
  const frameCache=new Map();
  const placeholder='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#e9eef5"/><text x="160" y="96" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#64748b">正在读取 CARLA 关键帧…</text></svg>');
  // Only a failed download drops a frame; a slow link keeps it so it can finish loading in place.
  // The gateway answers concurrent image reads of one job with 503 CARLA_KEYFRAME_BUSY (Retry-After 3), so retry.
  const preload=(frame,attempt=0)=>new Promise(resolve=>{
    const image=new Image(),timer=setTimeout(()=>resolve(frame),60000);
    image.onload=()=>{clearTimeout(timer);resolve(frame);};
    image.onerror=()=>{
      clearTimeout(timer);
      if(attempt>=3)resolve(null);
      else setTimeout(()=>resolve(preload(frame,attempt+1)),3000*(attempt+1));
    };
    image.src=frame.url;
  });
  // Each picture keeps the candidate at its own index, so later downloads never reshuffle pictures already shown.
  // A pending candidate keeps the placeholder; a failed one falls back to the next candidate that is not failed.
  function slotFrame(entry,index){
    const slots=entry.slots;
    if(!slots?.length)return null;
    const start=Math.abs(Number(index)||0)%slots.length;
    for(let step=0;step<slots.length;step++){
      const slot=slots[(start+step)%slots.length];
      if(slot!==false)return slot||null;
    }
    return null;
  }
  function showFrames(entry){
    for(const img of document.querySelectorAll('img[data-carla-frame]')){
      const frame=slotFrame(entry,img.dataset.carlaFrame);
      if(frame){if(img.getAttribute('src')!==frame.url){img.src=frame.url;img.alt=frame.label+'（CARLA 关键帧截图）';}}
      else if(!entry.loading&&img.dataset.fallback)img.src=img.dataset.fallback;
    }
    // Captions describe the shown keyframe instead of the demo sample's synthetic scene and labels.
    for(const line of document.querySelectorAll('[data-carla-caption]')){
      const frame=slotFrame(entry,line.dataset.carlaCaption);
      if(frame?.caption)line.textContent=frame.caption[Number(line.dataset.carlaLine)]||'';
    }
    window.dispatchEvent(new CustomEvent('reggauge-carla-frames'));
  }
  async function candidatesFor(live,job){
    const candidates=[],scene=job.caseId==='brake_camera_blackout'?' · 前车急刹与相机黑屏场景':'';
    const base='/api/v1/carla-jobs/'+encodeURIComponent(job.jobId);
    try{
      const shots=await live.request(base+'/live-keyframes');
      for(const item of shots.items||[])if(typeof item.imageUrl==='string'&&item.imageUrl.startsWith(base+'/live-keyframes/')){
        const channel=item.channel==='front'?'模型前视输入':'外部视角',phase=names[item.run]||item.run||'';
        candidates.push({url:item.imageUrl,label:'CARLA '+phase+' · '+channel+' 实时截图',
          caption:['CARLA '+phase+' · '+channel+(item.frontPerturbed?' · 前视已黑屏':'')+(item.frame!=null?' · 帧 '+item.frame:''),
            'CARLA 运行中实时截图'+(item.width&&item.height?' · '+item.width+'×'+item.height:'')+scene]});
      }
    }catch{}
    // Keyframes exist per recording: baseline / perturb (a compare job archives both).
    const runs=Object.keys(job.videos||{}).filter(run=>modes.includes(run));
    if(!runs.length)runs.push(...(job.mode==='compare'?['perturb','baseline']:modes.includes(job.mode)?[job.mode]:[]));
    runs.sort((a,b)=>Number(b==='perturb')-Number(a==='perturb'));
    for(const run of runs){
      try{
        const list=await live.request(base+'/keyframes?run='+encodeURIComponent(run));
        const group=run==='perturb'?'扰动（相机黑屏）':'基线（无故障）';
        for(const item of list.items||[])if(typeof item.imageUrl==='string'&&item.imageUrl.startsWith(base+'/')&&
          // The perturbed recording opens before the blackout is injected; its start frame shows a normal view.
          !(run==='perturb'&&(item.selection==='start'||!(Number(item.timeSeconds)>0))))
          candidates.push({url:item.imageUrl,label:'CARLA '+(names[run]||run)+' · '+(item.label||'关键帧'),
            caption:['CARLA '+group+' · '+(item.label||'关键帧')+(Number.isFinite(item.timeSeconds)?' · '+item.timeSeconds.toFixed(1)+' s':''),
              'CARLA 关键帧截图'+(item.width&&item.height?' · '+item.width+'×'+item.height:'')+scene]});
      }catch{}
    }
    return candidates;
  }
  // Local demo runs use the frames in place of demo pictures; real run pages show them as labelled scene references.
  function frames(project,{reference=false}={}){
    const live=window.RegGaugeLive;
    if((!RegGaugeTasks.localDemo&&!reference)||!live?.projectRole||live.projectId!==project)return null;
    if(!frameCache.has(project)){
      const entry={frames:[],loading:true};frameCache.set(project,entry);
      (async()=>{
        let candidates=[];
        for(let page=1;page<=3&&!candidates.length;page++){
          const history=await live.api.carlaJobs(project,page);
          for(const job of history.items){
            if(job.projectId!==project||job.collectionStatus!=='ready')continue;
            candidates=await candidatesFor(live,job);
            if(candidates.length){entry.actorCategories=Array.isArray(job.actorCategories)?job.actorCategories:null;break;}
          }
          if(!history.items.length||!(page*history.pageSize<history.total))break;
        }
        const loaded=new Array(candidates.length).fill(null);
        entry.slots=loaded;
        let next=0;
        const worker=async()=>{
          while(next<candidates.length){
            const index=next++,frame=await preload(candidates[index]);
            loaded[index]=frame||false;
            entry.frames=loaded.filter(Boolean);
            showFrames(entry);
          }
        };
        await Promise.all([worker(),worker()]);
      })().catch(()=>{}).finally(()=>{
        entry.loading=false;
        showFrames(entry);
      });
    }
    return frameCache.get(project);
  }
  function frameAt(project,index){
    const entry=frames(project);
    if(!entry)return null;
    const frame=slotFrame(entry,index);
    if(frame)return frame;
    return entry.loading?{url:placeholder,label:'正在读取 CARLA 关键帧截图',pending:true}:null;
  }
  // Platform categories present in the keyframes shown in place of demo pictures; null while demo pictures are shown.
  // Jobs don't report actorCategories yet, and every CARLA case offered so far spawns vehicles only.
  function sceneCategories(project){
    const entry=frames(project);
    if(!entry||!entry.loading&&!entry.frames.length)return null;
    return entry.actorCategories||['car'];
  }

  const referenceFrames=project=>frames(project,{reference:true});
  return {applies,previewApplies,load,caption,clipsForJob,forUnit,nameForUnit,frames,frameAt,referenceFrames,sceneCategories};
})();
