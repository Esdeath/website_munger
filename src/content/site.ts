export interface TopicDefinition {
  slug: string;
  title: string;
  description: string;
  keywords: string[];
}

export const SITE_URL = "https://munger.ayaseeri.com/";
export const SITE_TITLE = "查理·芒格知识库";

export interface SiteNetworkLink {
  label: string;
  href: string;
  current?: boolean;
}

// Sister sites in the ayaseeri.com network, shown as a switcher in the sidebar.
export const SITE_NETWORK: SiteNetworkLink[] = [
  { label: "段永平站", href: "https://www.ayaseeri.com/" },
  { label: "芒格", href: "https://munger.ayaseeri.com/", current: true },
  { label: "巴菲特", href: "https://buffett.ayaseeri.com/" },
  { label: "帕伯莱", href: "https://pabrai.ayaseeri.com/" }
];
export const SITE_AUTHOR = "寻长坡以滚雪球";
/** 旧署名与公众号名，保留给搜索引擎做同一实体识别。 */
export const SITE_AUTHOR_ALTERNATE_NAMES = ["滚雪球的Star", "芒格反着说"];
export const SITE_AUTHOR_URL = "https://xueqiu.com/u/lovelive";
export const SITE_AUTHOR_PROFILES = [
  "https://xueqiu.com/u/lovelive",
  "https://www.zhihu.com/people/shanks-16-68",
  "https://www.xiaohongshu.com/user/profile/68125976000000000d00ac5d"
];
export const SITE_DESCRIPTION = "按主题地图组织的查理·芒格思想知识库，连接解释文章、股东会记录、演讲访谈与原文出处。";
export const SITE_KEYWORDS = [
  "查理·芒格",
  "芒格",
  "Charlie Munger",
  "投资",
  "价值投资",
  "多元思维模型",
  "心理学误判",
  "股东会",
  "演讲访谈",
  "公司深读",
  "芒格评公司"
];

export const TOPICS: TopicDefinition[] = [
  {
    slug: "investment-principles",
    title: "投资原则",
    description: "投资判断、资本配置、长期复利和商业质量。",
    keywords: ["能力圈", "护城河", "长期持有", "复利", "内在价值", "机会成本", "资本配置", "定价权"]
  },
  {
    slug: "mental-model-lectures",
    title: "思维模型讲义",
    description: "从多元思维模型到终身学习的十二课，覆盖硬科学、误判心理学、商业判断与行动纪律。",
    keywords: ["多元思维模型", "概率", "会计", "硬科学", "生物学", "误判心理学", "规模效应", "竞争", "技术", "逆向思维", "检查清单", "理性", "终身学习"]
  },
  {
    slug: "human-misjudgment",
    title: "人性偏误",
    description: "心理倾向、误判机制、群体行为和 lollapalooza 叠加效应。",
    keywords: ["激励机制", "社会认同", "过度自信", "嫉妒", "承诺一致性倾向", "Lollapalooza", "巴甫洛夫联想"]
  },
  {
    slug: "character-conduct",
    title: "品格处世",
    description: "可靠、诚信、勤奋、好奇心和长期可信度。",
    keywords: ["诚信与声誉", "可靠", "勤奋", "好奇心", "延迟满足", "谦逊", "纪律", "自律", "避免愚蠢"]
  },
  {
    slug: "frequently-cited-people",
    title: "常引用人物",
    description: "芒格反复引用的人物和思想参照。",
    keywords: ["富兰克林", "格雷厄姆", "李光耀", "达尔文", "凯恩斯", "亚当斯密"]
  },
  {
    slug: "company-cases",
    title: "重点公司深读",
    description: "把芒格在股东会、股东信和访谈里评价过的公司重新综合成可读的深读页。",
    keywords: ["喜诗糖果", "可口可乐", "好市多", "苹果", "微软", "富国银行", "比亚迪", "柯达"]
  },
  {
    slug: "industry-comparison",
    title: "行业与公司对照",
    description: "按行业把公司放在一起比较：同一个生意，芒格为什么看好这一家、看空那一家。",
    keywords: ["消费品与品牌", "零售与服务业", "金融与保险", "科技与互联网", "工业汽车与航空", "传媒与报业"]
  },
  {
    slug: "disciplines",
    title: "学科体系",
    description: "心理学、工程学、会计学、历史和基础模型。",
    keywords: ["心理学", "工程学", "会计学", "历史", "物理学", "生物学", "哲学", "数学"]
  },
  {
    slug: "macro-warnings",
    title: "宏观警示",
    description: "通胀、利率、泡沫、杠杆和金融系统风险。",
    keywords: ["通货膨胀", "利率", "泡沫", "金融危机", "衍生品", "杠杆", "监管", "投机", "赌博"]
  }
];

export interface CompanyIndustryDefinition {
  slug: string;
  title: string;
  description: string;
}

/** 公司深读栏目下的行业分组；文章 frontmatter 的 industry 必须取这里的 slug。 */
export const COMPANY_INDUSTRIES: CompanyIndustryDefinition[] = [
  {
    slug: "consumer-brands",
    title: "消费品与品牌",
    description: "定价权、品牌记忆和重复消费。"
  },
  {
    slug: "retail-services",
    title: "零售与服务业",
    description: "成本、规模、周转和顾客信任。"
  },
  {
    slug: "finance-insurance",
    title: "金融与保险",
    description: "杠杆、信任、准备金和激励机制。"
  },
  {
    slug: "tech-internet",
    title: "科技与互联网",
    description: "变化越快，护城河越难维持。"
  },
  {
    slug: "industrial-auto-aviation",
    title: "工业、汽车与航空",
    description: "资本密集行业的诅咒与例外。"
  },
  {
    slug: "media-newspapers",
    title: "传媒与报业",
    description: "技术冲垮旧护城河之后。"
  },
  {
    slug: "berkshire-system",
    title: "伯克希尔体系",
    description: "蓝筹印花、西科金融与伯克希尔的资本配置机器。"
  }
];

/** 行业页里对照、但没有单独深读页的公司，用于总表页的补充名单。 */
export const COMPANY_INDUSTRY_MENTIONS: Record<string, string[]> = {
  "consumer-brands": ["卡夫", "亨氏", "好时", "箭牌", "爱马仕"],
  "retail-services": ["西尔斯", "山姆会员店", "奥乐齐", "亚马逊"],
  "finance-insurance": ["房利美", "储贷机构"],
  "tech-internet": ["IBM", "英特尔", "谷歌", "亚马逊", "台积电"],
  "industrial-auto-aviation": ["通用汽车", "波音", "全美航空", "伯灵顿北方铁路"],
  "media-newspapers": ["华盛顿邮报", "布法罗晚报", "纽约时报", "汤森路透", "里德·爱思唯尔"],
  "berkshire-system": ["伯克希尔"]
};
