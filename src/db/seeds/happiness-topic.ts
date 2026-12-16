import type { FieldworkSimulationConfig } from "../../domain/fieldwork";
import type { VariableDefinition, VariableDictionary } from "../../domain/variables/types";
import type { QuestionnaireData } from "../../lib/questionnaire-types";

export const HAPPINESS_DESCRIPTION = `<p>城市青年生活社区与商业综合体运营机构「青禾商业研究院」拟于下一年度在9个示范青年商圈升级「减压运动·夜间社交·心理轻疗愈」悦己生活配套。管理团队需要准确评估常住青年群体的主观生活幸福感水平及其与经济压力、睡眠休闲和悦己消费的结构关系，你将作为首席商务统计分析师，完整执行「问卷设计—首轮试投—回收质检—抽样调优—管理决策报告」五阶段闭环。</p>
<h3>目标总体与商业决策问题</h3>
<p>目标总体为示范城市9个代表性青年生活商圈中连续居住满6个月、年龄18—35岁的240名常住青年消费者（每行对应一名受访青年，青年编号已脱敏）。核心研究问题是：<strong>示范社区18—35岁常住青年的主观生活幸福感自评得分（0—10分）总体均值是多少分？</strong>该结论将与悦己消费支出、商业配套满意度交叉联动，直接支撑下一年度三大悦己业态面积配比与青年分层错峰消费补贴预算决策。</p>
<h3>抽样框数据结构与真实市场挑战</h3>
<p>青年总体按「青年发展阶段」划分为三个不等规模分层：高校在读与初入职场(18-22岁)（72人）、职场成长期青年(23-27岁)（108人）、职场熟龄与成家期(28-35岁)（60人）。抽样框共包含14个业务字段，涵盖青年发展阶段、城市线级、常住社区商圈、居住形态、生活幸福感得分（0—10分）、社会支持与归属感、身心健康自评、生活成本经济压力、日均有效睡眠时长、每周线下减压活动时长（0.0小时为合法有效观测，代表高压繁忙周无线下休闲）、月均悦己消费支出及青年商业配套满意度（空白代表近3个月未体验过社区商业配套）。</p>
<p><strong>市场响应特征预警：</strong>占总体45%的「职场成长期青年(23-27岁)」生活成本压力与加班强度最大、生活幸福感得分最低，但在外业推送问卷时拒访率最高；而生活较稳定的「职场熟龄与成家期(28-35岁)」应答最为积极。若首轮仅用简单随机抽样且不做分层控制或无回答权重校准，回收样本将产生显著的<strong>幸存者高估偏差</strong>（虚高估计青年整体幸福感），并混入少量闪电敷衍卷与直线机械作答卷。</p>
<h3>五阶段闭环任务指引</h3>
<ol>
<li><strong>商业问卷设计：</strong>参考14道推荐题目构建漏斗式商业调查问卷，使用「一键智能绑定变量」将题目关联至数据字典（确保主指标「生活幸福感得分」完成绑定、每周减压时长允许填0、配套满意度包含“近3个月未体验过”缺失映射），并完成受访者视角预试。</li>
<li><strong>首轮试投发放（Wave 1）：</strong>按先验经验标准差制定小规模试投方案，抽取试投名单并执行虚拟问卷发放，观察触达—完答漏斗。</li>
<li><strong>回收质检与诊断：</strong>在质检清洗台交互剔除闪电敷衍卷与直线作答卷，重点诊断23—27岁职场成长期青年高拒访引发的结构偏倚，提交《抽样与投放调优决策单》。</li>
<li><strong>调整思路与二轮投放（Wave 2）：</strong>一键代入首轮实测无回答率与样本方差重算正式轮样本量，升级为按「青年发展阶段」分层抽样（对比简单随机与系统抽样；青年个体无自然事前正值抽样规模度量，故PPS不适用），完成正式轮投放并核验多轮改进幅度。</li>
<li><strong>商务分析与决策报告：</strong>结合四口径误差带森林图、「青年发展阶段 × 生活幸福感得分」加权交叉对比与「月均悦己消费支出」分位数分析卡片，制定商业综合体减压业态配置与青年分层补贴策略报告。</li>
</ol>`;

export const happinessQuestionnaire: QuestionnaireData = {
    title: "城市青年生活幸福感与悦己消费需求商务统计调查",
    welcomeText: "您好！感谢参与「青禾商业研究院」城市青年生活品质与商业配套升级调研。本问卷面向在当前社区商圈连续居住满6个月、年龄18—35岁的常住青年，预计用时约3—5分钟。所有回答严格匿名脱敏保密，仅用于青年幸福感统计推断与减压商业配套规划，请按您近期的真实生活体验作答。",
    endingText: "衷心感谢您的真实分享！审核通过后系统将向您发放青年商圈夜间运动与文化市集通用体验券。本实验数据为商务统计教学合成总体，仅供定量调研与商业管理决策推演训练，不用于个体心理诊断。",
    questions: [
        { id: "hq1", section: "screening", type: "boolean", content: "您目前的周岁年龄是否在18岁至35岁之间？" },
        { id: "hq9", section: "screening", type: "boolean", content: "截至今天，您是否在当前城市的青年社区或商圈周边连续居住满6个月？" },
        { id: "hq2", section: "main", type: "numeric", content: "综合考量近期工作学业、生活品质与情绪体验，您对目前整体生活幸福感得分的自评是多少分？（0分表示非常不幸福，10分表示非常幸福，支持保留1位小数）", unit: "分", numericMin: 0, numericMax: 10, decimalPlaces: 1 },
        { id: "hq3", section: "main", type: "scale", content: "过去一个月，当遇到工作生活压力或需要倾诉协助时，您从家人、伴侣或朋友社群获得的社会支持与归属感有多强？", scaleMin: 1, scaleMax: 5, scaleMinLabel: "几乎没有", scaleMaxLabel: "非常充足" },
        { id: "hq4", section: "main", type: "scale", content: "总体而言，您对近期个人精力、体能状态与身心健康自评处于什么水平？", scaleMin: 1, scaleMax: 5, scaleMinLabel: "很差", scaleMaxLabel: "很好" },
        { id: "hq5", section: "main", type: "scale", content: "过去一个月，房租房贷、餐饮通勤及日常开销给您带来的生活成本经济压力有多大？", scaleMin: 1, scaleMax: 5, scaleMinLabel: "几乎无压力", scaleMaxLabel: "压力极大" },
        { id: "hq12", section: "main", type: "numeric", content: "过去一周，您在工作或学习日每晚的日均有效睡眠时长约为多少小时？（不含午睡，支持保留1位小数）", unit: "小时/晚", numericMin: 0, numericMax: 24, decimalPlaces: 1 },
        { id: "hq13", section: "main", type: "numeric", content: "过去一周，您投入运动健身、展览演出或朋友线下小聚等每周线下减压活动时长总计约多少小时？（当周因加班备考未参与请填0）", unit: "小时/周", numericMin: 0, numericMax: 168, decimalPlaces: 1 },
        { id: "hq15", section: "main", type: "numeric", content: "过去一个月，您在运动健身、文化演出、兴趣社交、品质咖啡茶饮及轻疗愈服务上的月均悦己消费支出约为多少元？", unit: "元/月", numericMin: 0, numericMax: 15000, decimalPlaces: 1 },
        { id: "hq14", section: "main", type: "single", content: "您对所在商圈近3个月内的夜间运动场馆、共享自习社交空间及青年文化市集等青年商业配套满意度如何？", options: ["非常不满意", "比较不满意", "一般", "比较满意", "非常满意", "近3个月未体验过"] },
        { id: "hq6", section: "main", type: "multiple", content: "下一年度商圈业态升级中，哪些配套服务最能有效缓解您的日常压力并提升生活幸福感？（最多选三项）", options: ["24小时自助健身与球馆", "高性价比青年共享轻食食堂", "静谧夜读与共享自习舱", "周末户外音乐与手作市集", "职场减压冥想与心理轻疗愈室", "宠物友好社交草坪", "青年兴趣搭子主题沙龙"], minSelect: 1, maxSelect: 3 },
        { id: "hq10", section: "background", type: "numeric", content: "您目前的周岁年龄是多少？", unit: "岁", numericMin: 18, numericMax: 35, decimalPlaces: 0 },
        { id: "hq7", section: "background", type: "single", content: "您当前所处的年龄与青年发展阶段属于哪一类？", options: ["高校在读与初入职场(18-22岁)", "职场成长期青年(23-27岁)", "职场熟龄与成家期(28-35岁)"] },
        { id: "hq11", section: "background", type: "single", content: "您目前最主要的居住形态是？", options: ["独立整租", "青年合租", "自有或家庭同住", "园区人才宿舍"] },
    ],
};

export const happinessFieldMapping = {
    identifier: "青年编号",
    numeric: [
        "生活幸福感得分",
        "社会支持与归属感",
        "身心健康自评",
        "生活成本经济压力",
        "年龄",
        "日均有效睡眠时长",
        "每周线下减压活动时长",
        "月均悦己消费支出",
    ],
    stratified: ["青年发展阶段", "城市线级"],
    others: ["常住社区商圈", "居住形态", "青年商业配套满意度"],
    analysisTarget: { kind: "mean" as const, field: "生活幸福感得分" },
    studyContract: {
        version: 1 as const,
        researchQuestion: "示范社区18—35岁常住青年的主观生活幸福感自评得分（0—10分）总体均值是多少分？",
        businessDecision: "确定下一年度青年商业综合体「减压运动·夜间社交·心理轻疗愈」三大悦己业态面积配比，并制定面向三类青年发展阶段客群的错峰消费券与会员权益补贴方案",
        targetPopulation: "示范城市9个代表性青年生活商圈中连续居住满6个月、年龄18—35岁的240名常住青年消费者",
        unitOfAnalysis: "一名18—35岁常住青年消费者",
        target: { kind: "mean" as const, field: "生活幸福感得分" },
    },
};

export const happinessFieldworkConfig: FieldworkSimulationConfig = {
    version: 1,
    preset: "stratum_differential",
    baseUnitNonResponseRate: 0.20,
    stratumField: "青年发展阶段",
    stratumNonResponseRates: {
        "高校在读与初入职场(18-22岁)": 0.15,
        "职场成长期青年(23-27岁)": 0.34,
        "职场熟龄与成家期(28-35岁)": 0.06,
    },
    baseSpeederRate: 0.07,
    baseStraightlinerRate: 0.05,
    baseItemSkipRate: 0.02,
    contactCostPerUnit: 2,
    incentiveCostPerComplete: 15,
};

const categorical = (field: string, values: string[], kind: "nominal" | "ordinal" = "nominal"): VariableDefinition => ({
    field, label: field, unit: "", kind, categories: values.map(value => ({ value, label: value })), missing: [null],
});
const continuous = (field: string, unit: string): VariableDefinition => ({
    field, label: field, unit, kind: "continuous", categories: [], missing: [null],
});
const ordinal = (field: string, labels: string[]): VariableDefinition => ({
    field, label: field, unit: "级", kind: "ordinal", categories: labels.map((label, index) => ({ value: index + 1, label })), missing: [null],
});

export const happinessVariables: VariableDefinition[] = [
    { field: "青年编号", label: "青年编号", unit: "", kind: "identifier", categories: [], missing: [null] },
    continuous("年龄", "岁"),
    categorical("青年发展阶段", ["高校在读与初入职场(18-22岁)", "职场成长期青年(23-27岁)", "职场熟龄与成家期(28-35岁)"], "ordinal"),
    categorical("常住社区商圈", ["科创新城人才公寓", "大学城文创街区", "CBD白领青年社区", "滨江艺术生活区", "数字产业园社区", "老城新消费街区", "轨交枢纽青年汇", "生态公园慢生活区", "潮玩夜市生活圈"]),
    categorical("城市线级", ["一线城市", "新一线城市", "二线城市"]),
    categorical("居住形态", ["独立整租", "青年合租", "自有或家庭同住", "园区人才宿舍"]),
    continuous("生活幸福感得分", "分"),
    ordinal("社会支持与归属感", ["几乎没有", "比较少", "一般", "比较多", "非常充足"]),
    ordinal("身心健康自评", ["很差", "较差", "一般", "较好", "很好"]),
    ordinal("生活成本经济压力", ["几乎无压力", "压力较小", "中等可控", "压力较大", "压力极大"]),
    continuous("日均有效睡眠时长", "小时/晚"),
    continuous("每周线下减压活动时长", "小时/周"),
    continuous("月均悦己消费支出", "元/月"),
    ordinal("青年商业配套满意度", ["非常不满意", "比较不满意", "一般", "比较满意", "非常满意"]),
];

export function createHappinessDictionary(source: string, revision = 1): VariableDictionary {
    return { source, revision, variables: structuredClone(happinessVariables) };
}
