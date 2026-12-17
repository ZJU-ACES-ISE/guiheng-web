import i18n from "i18next";
import { initReactI18next } from "react-i18next";
void i18n
  .use(initReactI18next)
  .init({
    lng: "zh-CN",
    fallbackLng: "zh-CN",
    interpolation: { escapeValue: false },
    resources: {
      "zh-CN": {
        translation: {
          nav: {
            home: "首页",
            workspace: "工作台",
            knowledge: "知识库",
            reports: "报告与结果",
            system: "系统管理",
          },
          common: {
            save: "保存",
            cancel: "取消",
            retry: "重新加载",
            search: "搜索",
            empty: "暂无数据",
            loading: "正在加载…",
          },
          mode: { demo: "演示数据", service: "服务数据" },
        },
      },
    },
  });
export default i18n;
