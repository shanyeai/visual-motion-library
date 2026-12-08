export const purposeGroups = [
  ["explanation", "讲清一件事"], ["screen", "展示操作"], ["media", "展示作品"],
  ["transition", "衔接内容"], ["numbers", "说明数据"], ["design", "设计参考"], ["unclassified", "待分类"]
];

const rules = [
  ["numbers", /图表|计数|坐标|公式|折线|数据|进度|涨跌|百分比|数字|数值|概率|直方/],
  ["transition", /转场|衔接|过渡|退场|章节|让位|交接/],
  ["screen", /录屏|界面|交互|输入框|按钮|键帽|操作演示|点击|拖拽|点按|滑块/],
  ["media", /展示作品|堆叠|作品墙|并排|对照|媒体|多图|产品特写/]
];
export function purposeFor(card, layout) {
  if (card.purposeGroup) return card.purposeGroup;
  const specific = [layout.effect, ...layout.scenes].join(" ");
  return rules.find(([, rule]) => rule.test(specific))?.[0] || "explanation";
}
export function pathToReuse(file) {
  const path = file?.path;
  return /^\/fredtalk\/(?:reuse-source|source)\/[a-f0-9]{16}\/[\w.-]+\.txt$/.test(path || "") ? path : "";
}
export function fredtalkCards(catalog) {
  return catalog.items.filter(item => item.id !== "design-typography").map(item => {
    const design = item.group !== "组件";
    const purposeGroup = design ? "design" : item.purposeGroup || "unclassified";
    const local = /^\/media\/fredtalk-[a-z0-9-]+\.mp4$/.test(item.localPreview?.video || "") ? item.localPreview : null;
    return {
      ...item, kind:"动效", fredtalk:true, purposeGroup,
      ...(local ? {media:local.video,mime:"video/mp4",cover:local.poster,mediaWidth:local.width,mediaHeight:local.height} : {}),
      durationSeconds:item.durationSeconds,
      cardLayout:{
        effect:item.title,
        subject:item.description,
        scenes:[item.purposeLabel, item.purposeDetail, design ? item.group : null].filter(Boolean),
        collectedOn:item.addedAt?.slice(0,10) || "2026-12-03"
      }
    };
  });
}
