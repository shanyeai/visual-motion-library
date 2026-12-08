const profiles = {
  text: ["用文字位置、字重或节奏突出重点", "片头钩子", "重点强调", "章节标题"],
  data: ["让数字、图表或分组随讲解变化", "数据口播", "图表动画", "指标揭晓"],
  process: ["按顺序展示对象之间的变化", "步骤演示", "原理动画", "口播配图"],
  cut: ["用切换动作衔接前后的画面", "章节转场", "镜头衔接", "节奏加速"],
  camera: ["用镜头的位置和角度引导视线", "主体揭晓", "产品特写", "空间交代"],
  light: ["用亮度、色温和光影塑造画面", "氛围铺垫", "人像补光", "产品打光"],
  style: ["为视频画面建立统一的视觉质感", "视觉定调", "封面主图", "画面统一"],
  print: ["用纸感、印刷纹理或套色塑造画面", "复古片头", "插画转场", "知识配图"],
  photo: ["用摄影质感表现真实或复古的画面", "纪实片头", "人物特写", "回忆段落"],
  graphic: ["用图形、构成和色块组织画面信息", "信息图解", "平面转场", "标题底板"],
  animation: ["用插画或动画质感塑造场景和角色", "角色出场", "故事插画", "情节过渡"],
  space: ["用立体空间和材质突出物体形状", "物体特写", "空间展示", "材质表现"],
  interface: ["用界面状态变化解释交互结果", "界面演示", "教程引导", "操作反馈"],
  reveal: ["用入场、遮罩或错峰出现组织信息", "主体揭晓", "口播配图", "画面切入"],
  atmosphere: ["用粒子、纹理或循环运动丰富层次", "氛围背景", "转场铺垫", "画面填充"],
  editing: ["把多种画面手法串成一个镜头", "口播配图", "概念解释", "章节过渡"],
};

const topicScenes = {
  "rolling-letter-path": ["片头钩子","字标入场","章节标题"],
  "counts-to-ratio": ["数据解读","数字揭晓","计算拆解"],
  "condition-picker": ["选项对照","变量演示","条件推演"],
  "directions-average": ["向量教学","路径规划","方案归纳"],
  "noise-cloud": ["降噪讲解","前后对照","口播配图"],
  "curve-landscape": ["曲线教学","空间推演","路径追踪"],
  "paper-thickness": ["折叠演示","厚度对比","数学科普"],
  "formula-to-linkage": ["公式动画","机构讲解","概念转场"],
  "segmented-progress": ["数字揭晓","进度更新","阶段对照"],
  "sampling-settings": ["参数演示","变量对照","界面演示"],
  "token-writeback": ["逐步揭晓","表格联动","原理示意"],
  "timeline-anchor": ["年份推进","证据切卡","章节转场"],
  "corpus-to-table": ["文本检索","表格联动","数据追溯"],
  "conditional-pairs": ["分屏对照","结果揭晓","输入输出"],
  "curve-to-field": ["原理示意","动线引导","递进展示"],
  "images-to-sheet": ["素材盘点","图片拼贴","样本对比"],
  "pixels-to-coordinate": ["像素科普","图像拆解","坐标动画"],
  story: ["口播配图","原理串讲","章节衔接"],
};

function profile(card) {
  const words = [card.title, card.aliases, card.category, card.curation?.mechanism].join(" ");
  if (/版画|印刷|risograph|lithograph|printmaking|woodcut|etching/i.test(words)) return profiles.print;
  if (card.kind==="风格") {
    if (/photo|heliography|film|cinema|daguerre|grain|摄影|胶片/i.test(words)) return profiles.photo;
    if (/anime|cartoon|comic|manga|illustration|painting|插画|动漫/i.test(words)) return profiles.animation;
    if (/\b3d\b|render|clay|voxel|isometric|cgi|三维|立体/i.test(words)) return profiles.space;
    if (/poster|bauhaus|geometric|abstract|kaleidoscope|collage|海报|拼贴/i.test(words)) return profiles.graphic;
    return profiles.style;
  }
  if (card.kind==="光影" || /lighting|light leak|光线|光照/.test(words)) return profiles.light;
  if (/文字|字幕|字母|typograph|letter|\btext\b|captions/i.test(words)) return profiles.text;
  if (/数字|图表|概率|计数|曲线|百分比|chart|graph|counter|ratio|number|progress/i.test(words)) return profiles.data;
  if (/转场|衔接|过渡|transition|match cut|editing/i.test(words)) return profiles.cut;
  if (card.kind==="运镜" || /运镜|机位|镜头推进|camera|framing|zoom|dolly/i.test(words)) return profiles.camera;
  if (/按钮|界面|点击|菜单|导航|loading|navigation|cursor|hover|interaction|scroll|switch|status|menu|input/i.test(words)) return profiles.interface;
  if (/粒子|噪声|循环|纹理|particle|noise|loop|ambient|texture/i.test(words)) return profiles.atmosphere;
  if (/遮罩|入场|揭晓|浮出|reveal|entrance|mask|opening|showcase/i.test(words)) return profiles.reveal;
  return card.items ? profiles.editing : profiles.process;
}

export function describeCard(card, motion) {
  const custom=card.cardLayout || card.template?.cardLayout;
  const [description,...scenes]=profile(card);
  const note=card.note?.match(/(?:^|\n)(?:对象与变化|动作后|适用口播)[｜ ]([^\n]+)/)?.[1];
  const words=custom?.subject || card.purpose || card.use || motion?.meaning?.["zh-Hans"] ||
    note || card.summary || card.description || description;
  const specificScenes=topicScenes[card.sourceKey?.split(":").at(-1)];
  const suppliedScenes=card.referenceCollection==="cat-top3" && specificScenes || custom?.scenes;
  const validScenes=Array.isArray(suppliedScenes) ? suppliedScenes.filter(scene=>typeof scene==="string") : [];
  const cardScenes=[...new Set([...validScenes.map(scene=>scene.trim()).filter(Boolean),...scenes])].slice(0,3);
  return {
    effect:custom?.effect || (card.items?card.title:card.title.replace(/^猫学长热门三片｜/,"").split(" · ")[0]),
    subject:words.replace(/\s+/g," ").trim() || description,
    scenes:cardScenes,
    collectedOn:custom?.collectedOn || card.collectedOn ||
      (card.curation?.run==="visual-motion-curation-200"?"2026-12-01":""),
  };
}
