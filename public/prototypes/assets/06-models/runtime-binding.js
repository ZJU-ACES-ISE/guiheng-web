'use strict';

window.RegGaugeRuntimeBinding = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const text = (data, name) => String(data.get(name) ?? '').trim();
  const localFile = entry => entry instanceof File && entry.name ? entry : null;
  const populated = file => {
    if (!file.size) throw Error(`文件 ${file.name} 为空，请重新选择。`);
    return file;
  };
  function parseJson(source, label) {
    try { return JSON.parse(source); }
    catch { throw Error(`${label}须为有效的 JSON。`); }
  }
  const isIdentifier = value => Number.isSafeInteger(value) && value >= 0;

  function selectedSource(data, assets, kind) {
    const file = localFile(data.get(kind + 'File'));
    const id = text(data, kind + 'Asset');
    const asset = id && assets.get(id);
    if (id && (!asset || asset.kind !== kind || asset.status !== 'stored')) {
      throw Error('所选项目文件当前不可用，请重新选择。');
    }
    if (file) return populated(file);
    if (!asset) throw Error(kind === 'model' ? '请选择 ONNX 模型文件。' : '请选择标注文件。');
    return asset;
  }

  function protocolFrom(data) {
    const dimension = ['inputHeight', 'inputWidth'].map(key => Number(text(data, key)));
    if (dimension.some(value => !Number.isSafeInteger(value) || value < 1)) throw Error('请输入模型的实际输入高度和宽度。');
    const number = key => {
      const raw = text(data, key);
      const value = Number(raw);
      if (!raw || !Number.isFinite(value)) throw Error('请检查运行协议中的数值。');
      return value;
    };
    const triple = (key, label) => {
      const raw = text(data, key);
      if (!raw) return null;
      const parts = raw.split(/[,，]/).map(part => part.trim());
      if (parts.length !== 3 || parts.some(part => !part || !Number.isFinite(Number(part)))) {
        throw Error(`${label}须填写 3 个数值，用逗号分隔。`);
      }
      return parts.map(Number);
    };
    const mapping = parseJson(text(data, 'classMapping'), '类别映射');
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) ||
        !Object.keys(mapping).length || Object.entries(mapping).some(([key, value]) =>
          !key.trim() || typeof value !== 'string' || !value.trim())) {
      throw Error('类别映射须填写 JSON 对象，值为标注类别，例如 {"0":"car"}。');
    }
    return {
      input_size: dimension, input_layout: text(data, 'inputLayout'),
      output_format: text(data, 'outputFormat'), box_coordinates: text(data, 'boxCoordinates'),
      resize_mode: text(data, 'resizeMode'), scale: number('scale'),
      mean: triple('mean', '均值'), std: triple('std', '标准差'),
      score_threshold: number('scoreThreshold'), nms_iou_threshold: number('nmsThreshold'),
      class_mapping: Object.fromEntries(Object.entries(mapping).map(([key, value]) => [key.trim(), value.trim()])),
      ignored_class_ids: text(data, 'ignoredIds').split(/[,，]/).map(value => value.trim()).filter(Boolean),
      ignore_reason: text(data, 'ignoreReason'),
    };
  }

  async function annotationPlan(source, data, assets) {
    if (!(source instanceof File)) return {asset: source};
    const document = parseJson(await source.text(), '标注文件');
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw Error('请选择 COCO JSON 或平台标注 JSON。');
    }
    if (!Array.isArray(document.images) || !Array.isArray(document.categories) || !Array.isArray(document.annotations)) {
      if (!Array.isArray(document.samples) || !document.samples.length) throw Error('请选择 COCO JSON 或引用项目图片 ID 的平台标注 JSON。');
      if (document.samples.some(sample => {
        const image = assets.get(sample?.imageAssetId);
        return image?.kind !== 'image' || image.status !== 'stored';
      })) throw Error('平台标注中的 imageAssetId 须引用本项目已上传的图片。可用 COCO JSON 为新图片建立关联。');
      return {source, kind:'annotation'};
    }
    if (!document.images.length || !document.categories.length) throw Error('COCO 标注需要包含图片和类别。');
    const imagesByName = new Map();
    function addImage(asset) {
      const name = asset instanceof File ? asset.name : asset.fileName;
      if (imagesByName.has(name)) throw Error(`选择的样例图有同名文件 ${name}，请为它保留一个来源。`);
      imagesByName.set(name, asset);
    }
    data.getAll('sampleFiles').map(localFile).filter(Boolean).forEach(file => addImage(populated(file)));
    for (const id of data.getAll('sampleAssets')) {
      const asset = assets.get(id);
      if (!asset || asset.kind !== 'image' || asset.status !== 'stored') throw Error('所选样例图片当前不可用，请重新选择。');
      addImage(asset);
    }
    const imageIds = new Set();
    const images = document.images.map(row => {
      const name = typeof row?.file_name === 'string' ? row.file_name.split(/[\\/]/).at(-1) : '';
      if (!isIdentifier(row?.id) || imageIds.has(row.id) || !name) throw Error('COCO 图片需有唯一的整数 ID 和文件名。');
      imageIds.add(row.id);
      const asset = imagesByName.get(name);
      if (!asset) throw Error(`请选择标注中引用的样例图 ${name}。`);
      return {imageId:row.id, source:asset};
    });
    const categoryIds = new Set(), categoryNames = new Set();
    const categories = document.categories.map(row => {
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      if (!isIdentifier(row?.id) || categoryIds.has(row.id) || !name) throw Error('COCO 类别需有唯一的整数 ID 和名称。');
      if (categoryNames.has(name)) throw Error(`COCO 类别名称 ${name} 重复，请保留唯一名称。`);
      categoryIds.add(row.id); categoryNames.add(name);
      // The category name becomes the platform class ID so it can match the contract class mapping (e.g. car).
      return {categoryId:row.id, id:name, name};
    });
    return {source, kind:'coco', images, categories};
  }

  function open({live, projectId, model, version, allowCurrent, modal, onBound}) {
    const label = esc(version.label);
    modal('建立运行绑定', `
      <form id="nativeBindingForm">
        <p class="dialog-description">将 ONNX、样例图和标注关联到一个模型版本。建立后可在此页运行样例。</p>
        <fieldset id="nativeBindingFields" style="border:0;padding:0;margin:0;min-width:0" disabled>
          <div class="adapt-form-grid">
            <label class="adapt-field"><span>绑定目标</span><select name="target">
              ${allowCurrent?`<option value="current">当前版本 ${label}</option>`:''}
              <option value="new">登记新版本</option>
            </select></label>
            <label class="adapt-field" id="nativeVersionLabel"><span>新版本标签</span>
              <input name="targetLabel" maxlength="128" placeholder="例如 v2"></label>
            ${allowCurrent?'':`<p class="dialog-description">当前版本 ${label} 已有契约或缺少可用于新接入的模型身份，请为所选 ONNX 登记新版本。</p>`}
            <label class="adapt-field"><span>上传 ONNX 模型</span><input name="modelFile" type="file" accept=".onnx"></label>
            <label class="adapt-field"><span>选择已上传模型</span><select name="modelAsset"><option value="">请选择</option></select></label>
            <label class="adapt-field"><span>上传样例图</span><input name="sampleFiles" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" multiple></label>
            <label class="adapt-field"><span>选择已上传样例图</span><select name="sampleAssets" multiple size="3"></select></label>
            <label class="adapt-field"><span>上传标注 JSON</span><input name="annotationFile" type="file" accept=".json,application/json">
              <small>COCO JSON 按文件名匹配所选样例图。平台 JSON 使用已上传图片的 ID。</small></label>
            <label class="adapt-field"><span>选择已上传标注</span><select name="annotationAsset"><option value="">请选择</option></select></label>
            <label class="adapt-field"><span>样例数据集名称</span><input name="datasetName" required maxlength="200" value="预运行样例"></label>
            <label class="adapt-field"><span>样例数据集版本</span><input name="datasetVersion" required maxlength="128" value="v1"></label>
          </div>
          <div class="form-section"><h3>运行协议</h3>
            <div class="adapt-form-grid">
              <label class="adapt-field"><span>输入高度</span><input name="inputHeight" type="number" min="1" required></label>
              <label class="adapt-field"><span>输入宽度</span><input name="inputWidth" type="number" min="1" required></label>
              <label class="adapt-field"><span>输入布局</span><select name="inputLayout"><option value="nchw">NCHW</option><option value="nhwc">NHWC</option></select></label>
              <label class="adapt-field"><span>输出格式</span><select name="outputFormat" required>
                <option value="">选择模型实际输出格式</option><option value="ssd">SSD</option><option value="xyxy">xyxy</option><option value="yolo">YOLO</option>
              </select></label>
              <label class="adapt-field"><span>输出坐标</span><select name="boxCoordinates" required>
                <option value="">请选择</option><option value="pixels">像素坐标</option><option value="normalized">归一化坐标</option>
              </select></label>
              <label class="adapt-field"><span>缩放策略</span><select name="resizeMode"><option value="letterbox">等比例填充</option><option value="stretch">拉伸至目标尺寸</option></select></label>
              <label class="adapt-field"><span>输入像素缩放系数</span><input name="scale" type="number" step="any" value="0.00392156862745098" required></label>
              <label class="adapt-field"><span>置信度阈值</span><input name="scoreThreshold" type="number" min="0" max="1" step="any" value="0.25" required></label>
              <label class="adapt-field"><span>NMS IoU 阈值</span><input name="nmsThreshold" type="number" min="0" max="1" step="any" value="0.5" required></label>
              <label class="adapt-field"><span>类别映射 JSON</span><textarea name="classMapping" rows="2" required placeholder='{"0":"car"}'></textarea>
                <small>键填写模型输出类别 ID，值填写标注类别。COCO 使用类别名称（name），须与契约的类别映射一致。</small></label>
            </div>
            <details class="form-section"><summary>更多预处理及类别设置</summary>
              <div class="adapt-form-grid">
                <label class="adapt-field"><span>RGB 均值（可选）</span><input name="mean" placeholder="0.485,0.456,0.406"></label>
                <label class="adapt-field"><span>RGB 标准差（可选）</span><input name="std" placeholder="0.229,0.224,0.225"></label>
                <label class="adapt-field"><span>忽略的模型类别 ID（可选）</span><input name="ignoredIds" placeholder="逗号分隔"></label>
                <label class="adapt-field"><span>忽略依据（可选）</span><input name="ignoreReason" maxlength="2000"></label>
              </div>
            </details>
          </div>
          <label><input type="checkbox" name="confirmProtocol" required> 已核对输入尺寸、预处理、输出格式和类别映射</label>
        </fieldset>
        <p id="nativeBindingProgress" role="status">正在读取项目文件…</p>
        <p id="nativeBindingError" class="form-error" role="alert"></p>
      </form>`, '<button type="button" data-close>取消</button><button type="submit" form="nativeBindingForm" class="primary" disabled>确认建立运行绑定</button>');

    const dialog = document.getElementById('modelDialog');
    const form = document.getElementById('nativeBindingForm');
    const fields = document.getElementById('nativeBindingFields');
    const progress = document.getElementById('nativeBindingProgress');
    const error = document.getElementById('nativeBindingError');
    const submit = dialog.querySelector('button[form="nativeBindingForm"]');
    const cancel = dialog.querySelector('#modelDialogFooter [data-close]');
    const assets = new Map();
    let busy = false;
    let preparedVersion;
    let importedAnnotation;

    const input = name => form.elements.namedItem(name);
    function setBusy(value) {
      busy=value;
      fields.disabled=value;
      submit.disabled=value;
      cancel.disabled=value;
    }
    const onCancel=event=>{ if(busy)event.preventDefault(); };
    dialog.addEventListener('cancel',onCancel);
    dialog.addEventListener('close',()=>dialog.removeEventListener('cancel',onCancel),{once:true});
    function showError(problem) {
      const details=Array.isArray(problem?.details?.fields)?problem.details.fields.map(item=>
        [item.path,item.message].filter(Boolean).join(' ')).join('。'):'';
      error.textContent=[problem?.message||'建立运行绑定失败。',details,problem?.traceId&&`追踪编号 ${problem.traceId}`].filter(Boolean).join(' ');
    }
    function updateTarget() {
      const creating=input('target').value==='new';
      document.getElementById('nativeVersionLabel').hidden=!creating;
      input('targetLabel').disabled=!creating;
      input('targetLabel').required=creating;
    }
    updateTarget();
    form.addEventListener('change',event=>{
      const name=event.target.name;
      if(name==='confirmProtocol')return;
      input('confirmProtocol').checked=false;
      if(name==='target')updateTarget();
      for(const kind of ['model','annotation']){
        if(name===kind+'File'&&event.target.files.length)input(kind+'Asset').value='';
        if(name===kind+'Asset'&&event.target.value)input(kind+'File').value='';
      }
    });

    function addFileChoices(records) {
      for(const asset of records){
        if(asset.projectId!==projectId)continue;
        assets.set(asset.assetId,asset);
        if(asset.status!=='stored')continue;
        const names={model:'modelAsset',image:'sampleAssets',annotation:'annotationAsset'};
        if(!Object.hasOwn(names,asset.kind))continue;
        input(names[asset.kind]).add(new Option(`${asset.fileName} · ${asset.assetId.slice(0,8)}`,asset.assetId));
      }
    }
    live.allPages(page=>live.api.files(projectId,page,undefined,100)).then(records=>{
      if(!form.isConnected||!dialog.open)return;
      addFileChoices(records);
      progress.textContent='';
      setBusy(false);
    }).catch(problem=>{
      if(!form.isConnected||!dialog.open)return;
      progress.textContent='';
      showError(problem);
    });

    async function storeFile(file,kind,modelVersionId,knownSha) {
      const sha256=knownSha||await live.fileDigest(file);
      const existing=[...assets.values()].find(item=>item.kind===kind&&item.fileName===file.name&&
        item.sha256===sha256&&item.sizeBytes===file.size&&(item.modelVersionId||null)===(modelVersionId||null)&&
        ['stored','awaiting_content'].includes(item.status));
      const record=existing||await live.api.createFile(projectId,{kind,fileName:file.name,sizeBytes:file.size,sha256,
        ...(modelVersionId?{modelVersionId}:{})});
      assets.set(record.assetId,record);
      const latest=record.status==='stored'?record:await live.api.file(record.assetId);
      const stored=latest.status==='awaiting_content'?await live.uploadFile(latest,file):latest;
      assets.set(stored.assetId,stored);
      if(stored.status!=='stored')throw Error(`文件 ${file.name} 未通过服务器校验。`);
      return stored;
    }

    async function prepareAnnotation(plan) {
      if(plan.asset)return plan.asset;
      if(plan.kind==='annotation')return storeFile(plan.source,'annotation');
      const images=[];
      for(const item of plan.images){
        progress.textContent=`正在准备样例图 ${images.length+1}/${plan.images.length}…`;
        const image=item.source instanceof File?await storeFile(item.source,'image'):item.source;
        images.push({imageId:item.imageId,assetId:image.assetId,expectedSha256:image.sha256});
      }
      progress.textContent='正在校验并转换 COCO 标注…';
      const source=await storeFile(plan.source,'coco');
      const body={sourceAssetId:source.assetId,expectedSourceSha256:source.sha256,images,categories:plan.categories};
      const key=JSON.stringify(body);
      if(importedAnnotation?.key===key)return importedAnnotation.asset;
      const {annotation}=await live.api.importCoco(projectId,body);
      importedAnnotation={key,asset:annotation};
      return annotation;
    }

    async function versionFor(data,identity) {
      if(text(data,'target')==='current'){
        if(!allowCurrent||version.identity!==identity)throw Error('模型文件的 SHA-256 与当前版本不一致，请使用原模型文件或选择登记新版本。');
        return version;
      }
      const label=text(data,'targetLabel');
      if(!label)throw Error('请填写新版本标签。');
      if(preparedVersion){
        if(preparedVersion.identity!==identity||preparedVersion.label!==label) {
          throw Error(`此前已登记 ${preparedVersion.label}。请使用同一模型文件和版本标签继续，或从模型列表打开该版本。`);
        }
        return preparedVersion;
      }
      progress.textContent='正在登记新模型版本…';
      preparedVersion=await live.api.createVersion(model.id,{label,identity,framework:'ONNX',format:'ONNX',taskType:'detection2d'});
      return preparedVersion;
    }

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(busy||fields.disabled)return;
      const data=new FormData(form);
      error.textContent='';
      setBusy(true);
      try {
        const protocol=protocolFrom(data);
        const datasetName=text(data,'datasetName'),versionLabel=text(data,'datasetVersion');
        if(!datasetName||!versionLabel||!data.get('confirmProtocol'))throw Error('请填写样例名称、版本并确认运行协议。');
        const modelSource=selectedSource(data,assets,'model');
        if(!/\.onnx$/i.test(modelSource instanceof File?modelSource.name:modelSource.fileName))throw Error('请选择 .onnx 模型文件。');
        const annotation=await annotationPlan(selectedSource(data,assets,'annotation'),data,assets);
        progress.textContent='正在核对模型文件摘要…';
        const digest=modelSource instanceof File?await live.fileDigest(modelSource):modelSource.sha256;
        const target=await versionFor(data,'sha256:'+digest);
        progress.textContent='正在准备 ONNX 模型…';
        let modelAsset=modelSource;
        if(modelSource instanceof File||modelSource.modelVersionId!==target.id){
          const file=modelSource instanceof File?modelSource:new File([
            await live.verifiedFile(modelSource.downloadUrl,modelSource.sha256,modelSource.sizeBytes),
          ],modelSource.fileName);
          modelAsset=await storeFile(file,'model',target.id,digest);
        }
        const annotationAsset=await prepareAnnotation(annotation);
        progress.textContent='正在建立运行绑定…';
        const binding=await live.api.nativeRuntime(target.id,{
          modelAssetId:modelAsset.assetId,annotationAssetId:annotationAsset.assetId,
          expectedAnnotationSha256:annotationAsset.sha256,datasetName,versionLabel,confirmProtocol:true,protocol,
        });
        if(binding.projectId!==projectId||binding.modelVersionId!==target.id)throw Error('返回的绑定不属于当前项目和模型版本。');
        onBound(binding);
      } catch(problem) {
        progress.textContent='';
        showError(problem);
        setBusy(false);
      }
    });
  }
  return {open};
})();
