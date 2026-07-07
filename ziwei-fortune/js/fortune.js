/*
 * 每日运势生成：以流年、流月、流日安宫，结合命盘本身的星曜与四化，
 * 转换为可读的中文运势文本与量化分数（分数同时供「择日建议」模块使用）。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      typeof require !== 'undefined' ? require('./lunar.js') : root.LunarCalendar,
      typeof require !== 'undefined' ? require('./ziwei.js') : root.ZiWei
    );
  } else {
    root.Fortune = factory(root.LunarCalendar, root.ZiWei);
  }
})(typeof window !== 'undefined' ? window : this, function (Lunar, ZiWei) {
  'use strict';

  function mod12(n) { return ((n % 12) + 12) % 12; }

  var STAR_INFO = {
    '紫微': { trait: '领导统御、贵人扶持', domain: ['事业', '总运'], good: '统筹规划、拜访贵人、争取主导权', avoid: '屈居人下、仓促让步', weight: 3 },
    '天机': { trait: '思维敏捷、善于谋划', domain: ['事业', '总运'], good: '策划学习、分析研究、请教专业人士', avoid: '仓促决定、过度多虑', weight: 2 },
    '太阳': { trait: '精力充沛、利公众事务', domain: ['事业', '总运'], good: '公开发表、拓展人脉、处理长辈事务', avoid: '熬夜过劳、忽略健康', weight: 2 },
    '武曲': { trait: '执行力强、利财务决断', domain: ['财运', '事业'], good: '谈判签约、理财规划、果断执行', avoid: '固执己见、冲动投资', weight: 2 },
    '天同': { trait: '心情放松、人际和谐', domain: ['感情', '总运'], good: '休闲社交、修复关系、放松身心', avoid: '过度安逸、拖延重要事项', weight: 1 },
    '廉贞': { trait: '应酬增多、情绪起伏', domain: ['感情', '总运'], good: '公关应酬、艺术创作', avoid: '桃色纠纷、酒后失言、口舌是非', weight: -1 },
    '天府': { trait: '财库稳固、运势平稳', domain: ['财运', '总运'], good: '储蓄规划、置产、稳健布局', avoid: '好高骛远、过度冒险', weight: 3 },
    '太阴': { trait: '细腻体贴、财运渐入佳境', domain: ['财运', '感情'], good: '家庭事务、财务规划、感情沟通', avoid: '情绪化决定、钻牛角尖', weight: 2 },
    '贪狼': { trait: '人缘活络、机会增多', domain: ['感情', '事业'], good: '社交拓展、才艺展示、把握机会', avoid: '欲望过度、决策草率、贪多嚼不烂', weight: 1 },
    '巨门': { trait: '口舌是非、沟通需谨慎', domain: ['感情', '总运'], good: '沉默是金、书面沟通', avoid: '口头承诺、争辩是非、签署重要文件', weight: -2 },
    '天相': { trait: '贵人扶持、利签约合作', domain: ['事业', '总运'], good: '签约合作、拜会贵人、注重形象', avoid: '忽略细节、轻信他人', weight: 2 },
    '天梁': { trait: '逢凶化吉、利寻求专业意见', domain: ['健康', '总运'], good: '请教长辈专家、处理纠纷、健康检查', avoid: '讳疾忌医、独断独行', weight: 2 },
    '七杀': { trait: '冲劲十足、适合破旧立新', domain: ['事业', '总运'], good: '开创新局、结构调整、果断行动', avoid: '意气用事、高风险投机', weight: -1 },
    '破军': { trait: '变动性强、利改革转型', domain: ['事业', '总运'], good: '改革创新、断舍离、转换跑道', avoid: '守成不变、原地踏步的重大承诺', weight: -1 }
  };

  var AUX_INFO = {
    '禄存': { text: '财运稳健，宜理财', weight: 2 },
    '天魁': { text: '贵人相助（男性/长辈贵人）', weight: 2 },
    '天钺': { text: '贵人相助（女性/晚辈贵人）', weight: 2 },
    '左辅': { text: '有人从旁协助', weight: 1 },
    '右弼': { text: '有人从旁协助', weight: 1 },
    '文昌': { text: '利文书、考试、学习', weight: 1 },
    '文曲': { text: '利文书、才艺、沟通', weight: 1 },
    '擎羊': { text: '易生摩擦冲突，忌动刀动土', weight: -2 },
    '陀罗': { text: '事情易拖延反复', weight: -2 },
    '地空': { text: '钱财耗损风险，忌投机', weight: -2 },
    '地劫': { text: '钱财耗损风险，忌借贷投资', weight: -2 }
  };

  var SIHUA_EFFECT = {
    '化禄': { text: '顺遂、有财喜', weight: 3 },
    '化权': { text: '掌控力增强，但也易强势起冲突', weight: 1 },
    '化科': { text: '名声、文书、考运俱佳', weight: 2 },
    '化忌': { text: '阻滞不顺，需特别谨慎', weight: -4 }
  };

  var SIX_CHONG = { 0: 6, 1: 7, 2: 8, 3: 9, 4: 10, 5: 11, 6: 0, 7: 1, 8: 2, 9: 3, 10: 4, 11: 5 };

  // 与 ziwei.js 中的十干四化表保持一致（用于计算流年四化）
  var SIHUA_TABLE = {
    0: { lu: '廉贞', quan: '破军', ke: '武曲', ji: '太阳' },
    1: { lu: '天机', quan: '天梁', ke: '紫微', ji: '太阴' },
    2: { lu: '天同', quan: '天机', ke: '文昌', ji: '廉贞' },
    3: { lu: '太阴', quan: '天同', ke: '天机', ji: '巨门' },
    4: { lu: '贪狼', quan: '太阴', ke: '右弼', ji: '天机' },
    5: { lu: '武曲', quan: '贪狼', ke: '天梁', ji: '文曲' },
    6: { lu: '太阳', quan: '武曲', ke: '太阴', ji: '天同' },
    7: { lu: '巨门', quan: '太阳', ke: '文曲', ji: '文昌' },
    8: { lu: '天梁', quan: '紫微', ke: '左辅', ji: '武曲' },
    9: { lu: '破军', quan: '巨门', ke: '太阴', ji: '贪狼' }
  };
  var SIHUA_LABEL = { lu: '化禄', quan: '化权', ke: '化科', ji: '化忌' };

  /**
   * 计算指定公历日期相对命盘的流年/流月/流日宫位
   */
  function getTransit(chart, y, m, d) {
    var lunar = Lunar.solar2lunar(y, m, d);
    var flowYearZhiIdx = Lunar.yearZhiIndex(lunar.lYear);
    var flowYearGanIdx = Lunar.yearGanIndex(lunar.lYear);
    var flowMonthIdx = mod12(flowYearZhiIdx + (lunar.lMonth - 1));
    var flowDayIdx = mod12(flowMonthIdx + ((lunar.lDay - 1) % 12));

    var flowSihua = SIHUA_TABLE[flowYearGanIdx];
    var flowStarToSihua = {};
    ['lu', 'quan', 'ke', 'ji'].forEach(function (key) {
      flowStarToSihua[flowSihua[key]] = SIHUA_LABEL[key];
    });

    return {
      lunar: lunar,
      flowYearIdx: flowYearZhiIdx,
      flowMonthIdx: flowMonthIdx,
      flowDayIdx: flowDayIdx,
      flowYearGanIdx: flowYearGanIdx,
      flowStarToSihua: flowStarToSihua
    };
  }

  function scorePalace(chart, branchIdx, flowStarToSihua) {
    var palace = ZiWei.findPalaceByBranch(chart, branchIdx);
    var score = 0;
    var notes = [];

    palace.mainStars.forEach(function (star) {
      var info = STAR_INFO[star.name];
      if (info) score += info.weight;
      if (star.sihua) {
        var eff = SIHUA_EFFECT[star.sihua];
        score += eff.weight;
        notes.push(star.name + '（本命' + star.sihua + '：' + eff.text + '）');
      }
      var flowSihuaLabel = flowStarToSihua[star.name];
      if (flowSihuaLabel) {
        var flowEff = SIHUA_EFFECT[flowSihuaLabel];
        score += flowEff.weight * 0.8;
        notes.push(star.name + '（流年' + flowSihuaLabel + '：' + flowEff.text + '）');
      }
    });

    palace.auxStars.forEach(function (name) {
      var info = AUX_INFO[name];
      if (info) {
        score += info.weight;
        notes.push(name + '：' + info.text);
      }
    });

    return { palace: palace, score: score, notes: notes };
  }

  function toneFromScore(score) {
    if (score >= 6) return { label: '大吉', summary: '运势极佳，适合主动出击、把握机会。' };
    if (score >= 3) return { label: '吉', summary: '运势不错，可积极推进重要事务。' };
    if (score >= 0) return { label: '平稳', summary: '运势平顺，按部就班、稳中求进为宜。' };
    if (score >= -3) return { label: '需谨慎', summary: '运势稍弱，宜谨慎行事、避免冲动决定。' };
    return { label: '宜静不宜动', summary: '运势偏弱，建议以静制动，重大决定尽量延后。' };
  }

  function buildDomainText(mainStars) {
    var byDomain = { '事业': [], '财运': [], '感情': [], '健康': [], '总运': [] };
    mainStars.forEach(function (star) {
      var info = STAR_INFO[star.name];
      if (!info) return;
      info.domain.forEach(function (d) {
        if (byDomain[d]) byDomain[d].push(star.name + '（' + info.trait + '）');
      });
    });
    var result = {};
    Object.keys(byDomain).forEach(function (d) {
      result[d] = byDomain[d].length ? byDomain[d].join('、') : null;
    });
    return result;
  }

  /**
   * 生成每日运势
   */
  function getDailyFortune(chart, y, m, d) {
    var transit = getTransit(chart, y, m, d);
    var dayResult = scorePalace(chart, transit.flowDayIdx, transit.flowStarToSihua);
    var tone = toneFromScore(dayResult.score);
    var domainText = buildDomainText(dayResult.palace.mainStars);

    var isChongLife = SIX_CHONG[chart.lifePalaceIndex] === transit.flowDayIdx;
    var isChongYear = SIX_CHONG[chart.yearZhiIdx] === transit.flowDayIdx;

    var goodList = [];
    var avoidList = [];
    dayResult.palace.mainStars.forEach(function (star) {
      var info = STAR_INFO[star.name];
      if (info) {
        goodList.push(info.good);
        avoidList.push(info.avoid);
      }
    });
    if (dayResult.palace.mainStars.length === 0) {
      goodList.push('宜以静制动、维持既有步调');
    }
    if (isChongLife) avoidList.push('今日冲命宫，忌搬迁、动土、签署重大合约');
    if (isChongYear) avoidList.push('今日冲太岁，宜保守行事');

    return {
      solarDate: { y: y, m: m, d: d },
      lunarDate: transit.lunar,
      transitPalaceName: dayResult.palace.palaceName,
      transitBranch: dayResult.palace.branchName,
      mainStars: dayResult.palace.mainStars.map(function (s) { return s.name; }),
      auxStars: dayResult.palace.auxStars,
      score: Math.round(dayResult.score * 10) / 10,
      tone: tone,
      domainText: domainText,
      notes: dayResult.notes,
      good: goodList,
      avoid: avoidList,
      isChongLife: isChongLife,
      isChongYear: isChongYear
    };
  }

  return {
    STAR_INFO: STAR_INFO,
    AUX_INFO: AUX_INFO,
    SIHUA_EFFECT: SIHUA_EFFECT,
    getTransit: getTransit,
    scorePalace: scorePalace,
    toneFromScore: toneFromScore,
    getDailyFortune: getDailyFortune
  };
});
