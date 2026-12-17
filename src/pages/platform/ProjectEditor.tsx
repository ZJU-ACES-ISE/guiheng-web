import { useEffect } from "react";
import { App, Form, Input, Modal, Select } from "antd";
import { usePlatform } from "@/features/platform/usePlatform";
import { projectSchema } from "@/features/platform/rules";
import type { Project } from "@/features/platform/types";
export function ProjectEditor({
  open,
  onClose,
  project,
  onSaved,
  title,
}: {
  open: boolean;
  onClose: () => void;
  project?: Project;
  onSaved?: (id: string) => void;
  title?: string;
}) {
  const [form] = Form.useForm(),
    { execute, busy } = usePlatform(),
    { message } = App.useApp();
  useEffect(() => {
    if (open) {
      form.resetFields();
      form.setFieldsValue(
        project || {
          owner: "测试负责人 A",
          organization: "示例实验室",
          members: ["测试负责人 A", "测试工程师 B"],
        },
      );
    }
  }, [open, project, form]);
  async function save() {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const parsed = projectSchema.safeParse(values);
    if (!parsed.success) {
      form.setFields(
        parsed.error.issues.map((i) => ({ name: i.path, errors: [i.message] })),
      );
      return;
    }
    const result = await execute(
      "project.save",
      project?.id || "",
      project?.id || "",
      parsed.data,
    );
    if (result) {
      message.success("项目档案已保存");
      onClose();
      onSaved?.(result.id);
    }
  }
  return (
    <Modal
      title={title || (project ? "编辑项目档案" : "新建项目")}
      open={open}
      onCancel={onClose}
      onOk={save}
      okText="保存项目"
      confirmLoading={busy}
      destroyOnHidden
      width={660}
    >
      <Form form={form} layout="vertical" requiredMark>
        <Form.Item
          name="name"
          label="项目名称"
          rules={[{ required: true, message: "请输入项目名称" }, { max: 80 }]}
        >
          <Input maxLength={80} />
        </Form.Item>
        <div className="native-form-grid">
          <Form.Item
            name="organization"
            label="责任单位"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="owner" label="负责人" rules={[{ required: true }]}>
            <Select
              options={["测试负责人 A", "测试工程师 B"].map((value) => ({
                value,
                label: value,
              }))}
            />
          </Form.Item>
        </div>
        <Form.Item
          name="members"
          label="项目成员"
          rules={[{ required: true, message: "至少选择一位成员" }]}
        >
          <Select
            mode="multiple"
            options={[
              "测试负责人 A",
              "测试工程师 B",
              "算法工程师 C",
              "数据工程师 D",
            ].map((value) => ({ value, label: value }))}
          />
        </Form.Item>
        <Form.Item name="description" label="项目说明">
          <Input.TextArea rows={3} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
