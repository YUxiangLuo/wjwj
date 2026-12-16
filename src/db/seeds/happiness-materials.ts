import * as XLSX from "xlsx";
import { happinessQuestionnaire, happinessVariables } from "./happiness-topic";

export function buildHappinessWorkbook(population: Array<Record<string, unknown>>) {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(population), "总体数据");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(happinessVariables.map(variable => ({
        字段: variable.field,
        含义: variable.label,
        测量类型: { identifier: "标识", continuous: "数值", ordinal: "有序分类", nominal: "无序分类" }[variable.kind],
        单位: variable.unit || "不适用",
        编码或范围: variable.categories.length
            ? variable.categories.map(category => `${category.value}=${category.label}`).join("；")
            : variable.field === "生活幸福感得分"
                ? "0.0—10.0分，保留1位小数"
                : variable.field === "年龄"
                    ? "18—35周岁整数"
                    : "见推荐问卷中的商业与生活测量口径",
        缺失说明: variable.field === "青年商业配套满意度"
            ? "空白表示近3个月未体验过所在商圈青年商业配套，不计入满意度有效分母"
            : variable.field === "每周线下减压活动时长"
                ? "0是有效观测（当周繁忙未参与线下减压活动），不作为缺失"
                : "空白为缺失；抽样框总体中本字段无缺失",
    }))), "变量说明");
    const notes = [
        { 项目: "商业情境", 说明: "「青禾商业研究院」城市青年生活幸福感与悦己商业业态升级调研，全部记录为确定性生成的商务统计教学总体，不含真实个人隐私信息。" },
        { 项目: "抽样框总体", 说明: "示范城市9个代表性青年生活商圈中连续居住满6个月的18—35岁常住青年240人。青年发展阶段：18-22岁72人、23-27岁108人、28-35岁60人。" },
        { 项目: "核心目标指标", 说明: "生活幸福感得分（0—10分）：受访青年的主观生活幸福感综合自评，目标为按常住青年个体等权的总体均值。" },
        { 项目: "试投质检与抽样调优", 说明: "首轮试投将暴露23—27岁职场成长期青年拒访率偏高（34%）引发的幸福感虚高幸存者偏差及少量闪电/直线废卷；正式轮须启用青年发展阶段分层抽样并代入实测参数重算样本量。" },
        { 项目: "商业分析与外推边界", 说明: "结合青年发展阶段交叉对比幸福感均值与月均悦己消费支出分布，支撑减压运动、夜间社交与轻疗愈业态配置，但横截面相关不等同于个体心理诊断或因果效应。" },
        ...happinessQuestionnaire.questions.map((question, index) => ({
            项目: `推荐题${index + 1}（${question.type}）`,
            说明: `${question.content}${question.options ? ` 选项：${question.options.join("；")}` : ""}`,
        })),
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(notes), "调查说明");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}
