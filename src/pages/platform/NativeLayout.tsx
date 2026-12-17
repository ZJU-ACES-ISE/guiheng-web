import {
  Component,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import {
  Outlet,
  useLocation,
  useNavigate,
  Link,
  useSearchParams,
} from "react-router";
import {
  Button,
  Dropdown,
  Menu,
  Popover,
  Select,
  Space,
  Tooltip,
  Alert,
} from "antd";
import { CaretDown, CaretLeft, SlidersHorizontal } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useAppDispatch } from "@/app/hooks";
import { setRole, setProject } from "@/features/platform/uiSlice";
import { usePlatform } from "@/features/platform/usePlatform";
import { isDemo, roleLabels, type Role } from "@/features/platform/types";
import {
  OfflineNotice,
  ErrorState,
  StorageNotice,
} from "@/components/platform/feedback";
import "@/features/platform/i18n";
import "@/styles/reference/prototype.css";
import "./native.css";
const asset = (file: string) => "/prototypes/assets/shared/title-bar/" + file;
const navigation = [
  ["home", "/home", "home"],
  ["workspace", "/workspace", "workbench"],
  ["knowledge", "/knowledge", "knowledge"],
  ["reports", "/reports", "reports"],
  ["system", "/system", "system"],
];
class PageBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    return this.state.error ? (
      <ErrorState
        error={this.state.error}
        onRetry={() => window.location.reload()}
      />
    ) : (
      this.props.children
    );
  }
}
export function NativeLayout() {
  const location = useLocation(),
    navigate = useNavigate(),
    dispatch = useAppDispatch(),
    { t } = useTranslation(),
    { role } = usePlatform();
  const [params] = useSearchParams(),
    [tools, setTools] = useState(false);
  useEffect(() => {
    const queryRole = params.get("role");
    if (isDemo && queryRole && Object.hasOwn(roleLabels, queryRole))
      dispatch(setRole(queryRole as Role));
  }, [params, dispatch]);
  const type = location.pathname.slice(1),
    classes =
      type === "workspace"
        ? "tasks-page is-hall"
        : type === "tasks"
          ? "tasks-page"
          : type === "configuration"
            ? "configuration-page"
            : type + "-page";
  const active =
    type === "knowledge"
      ? "knowledge"
      : type === "reports" && !params.get("project")
        ? "reports"
        : type === "system"
          ? "system"
          : "workspace";
  useEffect(() => {
    document.title = "规衡 AI · " + t("nav." + active);
  }, [active, t]);
  return (
    <div className={"native-ui " + classes} data-native-ui="true">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <header className="app-header title-spec-header">
        <Link to="/home" className="brand" aria-label="规衡 AI 首页">
          <img
            className="title-spec-brand"
            src={asset("brand.png")}
            width={233}
            height={34}
            alt="LOGO 规衡AI"
          />
        </Link>
        <Menu
          className="native-global-nav"
          mode="horizontal"
          selectedKeys={[active]}
          aria-label="全局导航"
          onClick={({ key }) =>
            navigate(navigation.find((n) => n[0] === key)![1])
          }
          items={navigation.map(([key, _path, icon]) => ({
            key,
            label: (
              <span className="native-nav-label">
                <img
                  src={asset(
                    icon + (active === key ? "-selected.svg" : "-default.svg"),
                  )}
                  width={24}
                  height={24}
                  alt=""
                />
                <span>{t("nav." + key)}</span>
              </span>
            ),
          }))}
        />
        <div className="header-user">
          <Tooltip title="待复核任务">
            <Button
              type="text"
              className="title-notification"
              aria-label="查看待复核任务"
              onClick={() => navigate("/workspace?bucket=review")}
            >
              <img
                src={asset("notification.svg")}
                width={38}
                height={38}
                alt=""
              />
            </Button>
          </Tooltip>
          <img
            className="native-avatar"
            src={asset("user-avatar.png")}
            width={40}
            height={40}
            alt=""
          />
          <span>{roleLabels[role]}</span>
          <Button
            type="text"
            aria-label="用户菜单"
            icon={<CaretDown size={16} />}
            onClick={() => setTools(true)}
          />
        </div>
      </header>
      <OfflineNotice />
      <StorageNotice />
      <PageBoundary key={location.pathname}>
        <Outlet />
      </PageBoundary>
      {isDemo && (
        <div className="native-demo-tools">
          <Popover
            title="演示环境"
            open={tools}
            onOpenChange={setTools}
            trigger="click"
            content={
              <Space direction="vertical">
                <label htmlFor="nativeDemoRole">演示角色</label>
                <Select
                  id="nativeDemoRole"
                  aria-label="演示角色"
                  value={role}
                  options={Object.entries(roleLabels).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  onChange={(value) => dispatch(setRole(value))}
                  style={{ width: 210 }}
                />
                <Alert
                  type="info"
                  message="本机演示数据；未连接执行服务。"
                  showIcon
                />
              </Space>
            }
          >
            <Button icon={<SlidersHorizontal size={16} />}>演示数据</Button>
          </Popover>
        </div>
      )}
    </div>
  );
}
export function ProjectSwitcher({ project }: { project: string }) {
  const { data } = usePlatform(),
    navigate = useNavigate(),
    dispatch = useAppDispatch();
  const options = (data?.projects || [])
    .filter((p) => p.status !== "ARCHIVED")
    .map((p) => ({ key: p.id, label: p.name }));
  return (
    <Dropdown
      menu={{
        items: options,
        selectedKeys: [project],
        onClick: ({ key }) => {
          dispatch(setProject(key));
          navigate("/tasks?project=" + encodeURIComponent(key));
        },
      }}
    >
      <Button type="link" className="project-switcher">
        切换项目 ↗
      </Button>
    </Dropdown>
  );
}
export function ProjectScope({
  project,
  active,
  task,
}: {
  project: string;
  active: "config" | "tasks" | "reports";
  task?: string;
}) {
  const { data } = usePlatform();
  const name =
    data?.projects.find((p) => p.id === project)?.name || "项目不可用";
  const items = [
    [
      "config",
      "测试配置",
      "/configuration?project=" + project + (task ? "&task=" + task : ""),
    ],
    ["tasks", "项目用例", "/tasks?project=" + project + "&view=cases"],
    ["reports", "项目报告", "/reports?project=" + project],
  ];
  return (
    <div className="project-context">
      <div>
        <Link className="project-back" to="/workspace" aria-label="返回工作台">
          <CaretLeft size={16} />
        </Link>
        <span>当前项目</span>
        <strong>{name}</strong>
        <ProjectSwitcher project={project} />
      </div>
      <nav aria-label="项目内导航">
        {items.map(([key, label, url]) => (
          <Link
            key={key}
            to={url}
            aria-current={active === key ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
