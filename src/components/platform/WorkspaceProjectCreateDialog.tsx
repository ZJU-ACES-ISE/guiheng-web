import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Alert, App, Button, Form, Input, Modal } from "antd";
import { X } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can } from "@/features/platform/rules";
import { workspaceProjectPayload } from "@/features/platform/workspaceProject";

export function WorkspaceProjectCreateDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { execute, role, busy } = usePlatform();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const nameInput = useRef<ComponentRef<typeof Input>>(null);
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [owner] = useState(
    role === "engineer" ? "测试工程师 B" : "测试负责人 A",
  );
  const previousOwner = useRef(owner);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const locked = saving || busy;
  useEffect(() => {
    const background = document.querySelector<HTMLElement>("[data-native-ui]");
    if (!background) return;
    const previous = background.inert;
    background.inert = true;
    return () => {
      background.inert = previous;
    };
  }, []);
  function close() {
    if (submitting.current) return;
    onClose();
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }
  async function save() {
    if (locked || submitting.current || !can(role, "project.write")) return;
    submitting.current = true;
    try {
      const values = await form.validateFields().catch(() => null);
      if (!values) {
        nameInput.current?.focus();
        return;
      }
      const parsed = workspaceProjectPayload(values);
      if (!parsed.success) {
        form.setFields(
          parsed.error.issues.map((issue) => ({
            name: issue.path,
            errors: [issue.message],
          })),
        );
        return;
      }
      setError("");
      setSaving(true);
      const result = await execute("project.save", "", "", parsed.data);
      if (!result) {
        setError("项目未创建，填写内容已保留，请根据提示重试。");
        return;
      }
      message.success("项目已创建");
      onClose();
      onSaved(result.id);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  return (
    <Modal
      open
      centered
      width={700}
      rootClassName="native-workspace-create-dialog"
      title={
        <div>
          <p>工作台</p>
          <h2>新建测试配置</h2>
        </div>
      }
      closeIcon={<X size={18} aria-hidden="true" />}
      closable={!locked}
      maskClosable={!locked}
      keyboard={!locked}
      onCancel={close}
      afterOpenChange={(visible) => visible && nameInput.current?.focus()}
      footer={
        <>
          <Button onClick={close} disabled={locked} autoInsertSpace={false}>
            取消
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            form="workspace-create-project"
            aria-label="创建项目"
            aria-busy={locked}
            loading={locked}
            disabled={locked || !can(role, "project.write")}
          >
            创建项目
          </Button>
        </>
      }
    >
      <p className="native-workspace-create-description">
        创建项目档案后，再登记模型版本、添加用例并配置测试规则。
      </p>
      <Form
        id="workspace-create-project"
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ owner, members: owner }}
        disabled={locked}
        onFinish={save}
        onFinishFailed={() => nameInput.current?.focus()}
        onValuesChange={() => setError("")}
      >
        <div className="native-workspace-create-fields">
          <Form.Item
            className="native-workspace-create-full"
            name="name"
            label={
              <span>
                项目名称 <i aria-hidden="true">*</i>
              </span>
            }
            rules={[
              { required: true, whitespace: true, message: "请输入项目名称" },
              { max: 80, message: "项目名称不能超过 80 字" },
            ]}
          >
            <Input
              ref={nameInput}
              aria-label="项目名称"
              maxLength={80}
              placeholder="例如：道路目标检测准确性与鲁棒性验证"
              aria-required="true"
            />
          </Form.Item>
          <Form.Item
            name="owner"
            label={
              <span>
                项目负责人 <i aria-hidden="true">*</i>
              </span>
            }
            rules={[{ required: true, message: "请选择项目负责人" }]}
          >
            <select
              aria-label="项目负责人"
              aria-required="true"
              disabled={locked}
              onChange={(event) => {
                if (form.getFieldValue("members") === previousOwner.current) {
                  form.setFieldValue("members", event.target.value);
                }
                previousOwner.current = event.target.value;
              }}
            >
              {[
                "测试负责人 A",
                "测试工程师 B",
                "算法工程师 C",
                "数据工程师 D",
              ].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Form.Item>
          <Form.Item
            name="members"
            label={
              <span>
                项目成员 <i aria-hidden="true">*</i>
              </span>
            }
            extra="负责人会自动纳入成员。"
          >
            <Input aria-label="项目成员" placeholder="用逗号或换行分隔成员" />
          </Form.Item>
          <Form.Item label="创建时间" extra="项目档案和项目管理中可追溯。">
            <Input aria-label="创建时间" value="创建后自动记录" readOnly />
          </Form.Item>
          <Form.Item
            className="native-workspace-create-full"
            name="description"
            label={
              <span>
                项目说明 <small>选填</small>
              </span>
            }
            rules={[{ max: 1000, message: "项目说明不能超过 1000 字" }]}
          >
            <Input.TextArea
              aria-label="项目说明"
              rows={3}
              maxLength={1000}
              placeholder="补充测试目标、范围或其他说明"
            />
          </Form.Item>
        </div>
        <p className="native-workspace-create-hint">
          <strong>模型版本规则：</strong>
          一个项目可以在“契约校验”中登记多个模型版本；每次测试配置可选择多个已验证版本，运行记录会保留全部模型与契约修订快照。
        </p>
        {error && <Alert type="error" message={error} showIcon />}
      </Form>
    </Modal>
  );
}
