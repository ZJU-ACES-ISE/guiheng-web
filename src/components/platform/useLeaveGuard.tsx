import { Modal, Button, Space } from "antd";
import { useEffect, useRef } from "react";
import { useBlocker } from "react-router";
export function useLeaveGuard(
  dirty: boolean,
  onSave: () => Promise<boolean>,
  onDiscard: () => void = () => {},
) {
  const bypass = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !bypass.current &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );
  useEffect(() => {
    if (!dirty) return;
    const listener = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, [dirty]);
  const dialog = (
    <Modal
      title="有尚未保存的修改"
      open={blocker.state === "blocked"}
      onCancel={() => blocker.reset?.()}
      footer={
        <Space>
          <Button onClick={() => blocker.reset?.()}>继续编辑</Button>
          <Button
            danger
            onClick={() => {
              onDiscard();
              blocker.proceed?.();
            }}
          >
            放弃修改并离开
          </Button>
          <Button
            type="primary"
            onClick={async () => {
              if (await onSave()) blocker.proceed?.();
            }}
          >
            保存并离开
          </Button>
        </Space>
      }
    >
      离开前可保存草稿。已提交的运行快照不会被草稿覆盖。
    </Modal>
  );
  return {
    dialog,
    allow: () => {
      bypass.current = true;
    },
  };
}
