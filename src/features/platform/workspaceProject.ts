import { projectSchema } from "./rules";

export function workspaceProjectPayload(values: {
  name: string;
  owner: string;
  members?: string;
  description?: string;
}) {
  const owner = values.owner.trim();
  const members = [
    ...new Set(
      [...(values.members || "").split(/[，,、\n]/u), owner]
        .map((member) => member.trim())
        .filter(Boolean),
    ),
  ];
  return projectSchema.safeParse({
    name: values.name,
    owner,
    members,
    description: (values.description || "").trim(),
    organization: "示例实验室",
  });
}
