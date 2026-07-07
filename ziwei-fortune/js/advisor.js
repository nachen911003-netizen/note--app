/*
 * 重大决策择日建议：在指定的日期范围内，针对不同决策类型（事业/财务/感情/搬迁/健康/签约等）
 * 对每一天评分并排序，给出推荐日期与理由。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      typeof require !== 'undefined' ? require('./lunar.js') : root.LunarCalendar,
      typeof require !== 'undefined' ? require('./ziwei.js') : root.ZiWei,
      typeof require !== 'undefined' ? require('./fortune.js') : root.Fortune
    );
  } else {
    root.Advisor = factory(root.LunarCalendar, root.ZiWei, root.Fortune);
  }
})(typeof window !== 'undefined' ? window : this, function (Lunar, ZiWei, Fortune) {
  'use strict';

  var CATEGORIES = {
    career: { label: '创业 / 事业变动', palaces: ['官禄宫'], weight: 1.3 },
    finance: { label: '投资 / 重大财务决定', palaces: ['财帛宫', '田宅宫'], weight: 1.3 },
    marriage: { label: '结婚 / 告白 / 感情决定', palaces: ['夫妻宫'], weight: 1.3 },
    contract: { label: '签约 / 合作洽谈', palaces: ['官禄宫', '交友宫'], weight: 1.2 },
    relocation: { label: '搬家 / 远行 / 置产', palaces: ['迁移宫', '田宅宫'], weight: 1.2 },
    jobsearch: { label: '求职 / 面试 / 考试', palaces: ['官禄宫'], weight: 1.2 },
    health: { label: '就医 / 手术安排', palaces: ['疾厄宫'], weight: 1.3 }
  };

  function addDays(y, m, d, n) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + n);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function evaluateForCategory(chart, y, m, d, categoryKey) {
    var category = CATEGORIES[categoryKey];
    var transit = Fortune.getTransit(chart, y, m, d);
    var dayScoreResult = Fortune.scorePalace(chart, transit.flowDayIdx, transit.flowStarToSihua);
    var totalScore = dayScoreResult.score;
    var relatedNotes = [];

    category.palaces.forEach(function (palaceName) {
      var natalPalace = ZiWei.findPalaceByName(chart, palaceName);
      if (natalPalace.branchIndex === transit.flowDayIdx) {
        totalScore += 4 * category.weight;
        relatedNotes.push('今日流日恰好落在本命「' + palaceName + '」，该领域运势直接受今日星曜影响');
      }
      var branchScore = Fortune.scorePalace(chart, natalPalace.branchIndex, transit.flowStarToSihua);
      totalScore += branchScore.score * 0.3 * category.weight;
    });

    var SIX_CHONG = { 0: 6, 1: 7, 2: 8, 3: 9, 4: 10, 5: 11, 6: 0, 7: 1, 8: 2, 9: 3, 10: 4, 11: 5 };
    var chongPenalty = 0;
    if (SIX_CHONG[chart.lifePalaceIndex] === transit.flowDayIdx) {
      chongPenalty += 3;
      relatedNotes.push('今日冲命宫，一般不建议作重大决定');
    }
    if (SIX_CHONG[chart.yearZhiIdx] === transit.flowDayIdx) {
      chongPenalty += 2;
      relatedNotes.push('今日冲太岁');
    }
    totalScore -= chongPenalty;

    return {
      date: { y: y, m: m, d: d },
      lunar: transit.lunar,
      score: Math.round(totalScore * 10) / 10,
      dayPalaceName: dayScoreResult.palace.palaceName,
      mainStars: dayScoreResult.palace.mainStars.map(function (s) { return s.name; }),
      notes: dayScoreResult.notes.concat(relatedNotes)
    };
  }

  /**
   * 在 [startY,startM,startD] 起的 rangeDays 天内，为指定决策类型寻找最佳日期
   */
  function recommendDates(chart, categoryKey, startDate, rangeDays, topN) {
    if (!CATEGORIES[categoryKey]) throw new Error('未知的决策类型: ' + categoryKey);
    topN = topN || 5;
    var results = [];
    for (var i = 0; i < rangeDays; i++) {
      var d = addDays(startDate.y, startDate.m, startDate.d, i);
      results.push(evaluateForCategory(chart, d.y, d.m, d.d, categoryKey));
    }
    results.sort(function (a, b) { return b.score - a.score; });
    var best = results.slice(0, topN);
    var worst = results.slice().sort(function (a, b) { return a.score - b.score; }).slice(0, 3);
    return {
      category: CATEGORIES[categoryKey],
      best: best,
      worst: worst,
      all: results
    };
  }

  return {
    CATEGORIES: CATEGORIES,
    recommendDates: recommendDates,
    evaluateForCategory: evaluateForCategory
  };
});
