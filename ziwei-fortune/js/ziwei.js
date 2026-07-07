/*
 * 紫微斗数排盘引擎：定命身宫、五行局、十四主星、四化、辅星安位。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(typeof require !== 'undefined' ? require('./lunar.js') : root.LunarCalendar);
  } else {
    root.ZiWei = factory(root.LunarCalendar);
  }
})(typeof window !== 'undefined' ? window : this, function (Lunar) {
  'use strict';

  var TIAN_GAN = Lunar.TIAN_GAN;
  var DI_ZHI = Lunar.DI_ZHI;

  var PALACE_NAMES = ['命宫', '兄弟宫', '夫妻宫', '子女宫', '财帛宫', '疾厄宫', '迁移宫', '交友宫', '官禄宫', '田宅宫', '福德宫', '父母宫'];

  function mod12(n) { return ((n % 12) + 12) % 12; }
  function mod10(n) { return ((n % 10) + 10) % 10; }

  // ---- 五行局：纳音表 ----
  // 每组覆盖两个连续干支（如 甲子/乙丑），共 30 组，按 60 甲子序号 idx>>1 索引
  var NAYIN = [
    { name: '海中金', element: '金' }, { name: '炉中火', element: '火' },
    { name: '大林木', element: '木' }, { name: '路旁土', element: '土' },
    { name: '剑锋金', element: '金' }, { name: '山头火', element: '火' },
    { name: '涧下水', element: '水' }, { name: '城头土', element: '土' },
    { name: '白蜡金', element: '金' }, { name: '杨柳木', element: '木' },
    { name: '泉中水', element: '水' }, { name: '屋上土', element: '土' },
    { name: '霹雳火', element: '火' }, { name: '松柏木', element: '木' },
    { name: '长流水', element: '水' }, { name: '砂中金', element: '金' },
    { name: '山下火', element: '火' }, { name: '平地木', element: '木' },
    { name: '壁上土', element: '土' }, { name: '金箔金', element: '金' },
    { name: '覆灯火', element: '火' }, { name: '天河水', element: '水' },
    { name: '大驿土', element: '土' }, { name: '钗钏金', element: '金' },
    { name: '桑柘木', element: '木' }, { name: '大溪水', element: '水' },
    { name: '沙中土', element: '土' }, { name: '天上火', element: '火' },
    { name: '石榴木', element: '木' }, { name: '大海水', element: '水' }
  ];

  var BUREAU_BY_ELEMENT = { '水': { num: 2, name: '水二局' }, '木': { num: 3, name: '木三局' }, '金': { num: 4, name: '金四局' }, '土': { num: 5, name: '土五局' }, '火': { num: 6, name: '火六局' } };

  function nayinOf(ganIdx, zhiIdx) {
    var jiaziIdx = jiaziIndex(ganIdx, zhiIdx);
    return NAYIN[Math.floor(jiaziIdx / 2)];
  }

  // 六十甲子序号 (0-59)：甲子=0
  function jiaziIndex(ganIdx, zhiIdx) {
    for (var i = 0; i < 60; i++) {
      if (i % 10 === ganIdx && i % 12 === zhiIdx) return i;
    }
    return 0;
  }

  // 宫干：五虎遁（与月干起法相同的规则），从寅宫开始按年干确定
  var MONTH_GAN_START = [2, 4, 6, 8, 0]; // 甲己->丙寅起
  function palaceGanIndex(yearGanIdx, palaceZhiIdx) {
    var startGan = MONTH_GAN_START[yearGanIdx % 5];
    // 寅(2)宫为起点，palaceZhiIdx 相对寅的偏移
    var offset = mod12(palaceZhiIdx - 2);
    return mod10(startGan + offset);
  }

  // ---- 命宫、身宫 ----
  function lifePalaceIndex(lMonth, hourZhiIdx) {
    return mod12(2 + (lMonth - 1) - hourZhiIdx);
  }
  function bodyPalaceIndex(lMonth, hourZhiIdx) {
    return mod12(2 + (lMonth - 1) + hourZhiIdx);
  }

  // ---- 紫微星定位 ----
  function locateZiwei(lunarDay, bureau) {
    var m = Math.ceil(lunarDay / bureau) * bureau;
    var diff = m - lunarDay;
    var quotient = m / bureau;
    var steps = quotient - 1;
    if (diff % 2 === 0) steps += diff; else steps -= diff;
    return mod12(2 + steps);
  }

  var ZIWEI_SERIES_OFFSETS = { '紫微': 0, '天机': -1, '太阳': -3, '武曲': -4, '天同': -5, '廉贞': -8 };
  var TIANFU_SERIES_OFFSETS = { '天府': 0, '太阴': 1, '贪狼': 2, '巨门': 3, '天相': 4, '天梁': 5, '七杀': 6, '破军': 9 };

  var MAIN_STAR_NATURE = {
    '紫微': '帝座，尊贵领导之星', '天机': '智慧谋略之星', '太阳': '光明权贵之星', '武曲': '财帛决断之星',
    '天同': '福泽和缓之星', '廉贞': '次桃花，是非变动之星', '天府': '库藏稳重之星', '太阴': '田宅柔情之星',
    '贪狼': '欲望人缘之星', '巨门': '口舌是非之星', '天相': '辅佐印绶之星', '天梁': '荫庇老成之星',
    '七杀': '肃杀冲锋之星', '破军': '破旧革新之星'
  };

  function placeMainStars(ziweiIdx) {
    var stars = {}; // zhiIdx -> [star names]
    for (var i = 0; i < 12; i++) stars[i] = [];
    Object.keys(ZIWEI_SERIES_OFFSETS).forEach(function (name) {
      var idx = mod12(ziweiIdx + ZIWEI_SERIES_OFFSETS[name]);
      stars[idx].push(name);
    });
    var tianfuIdx = mod12(4 - ziweiIdx);
    Object.keys(TIANFU_SERIES_OFFSETS).forEach(function (name) {
      var idx = mod12(tianfuIdx + TIANFU_SERIES_OFFSETS[name]);
      stars[idx].push(name);
    });
    return { stars: stars, tianfuIdx: tianfuIdx };
  }

  // ---- 四化 ----
  var SIHUA_TABLE = {
    0: { lu: '廉贞', quan: '破军', ke: '武曲', ji: '太阳' }, // 甲
    1: { lu: '天机', quan: '天梁', ke: '紫微', ji: '太阴' }, // 乙
    2: { lu: '天同', quan: '天机', ke: '文昌', ji: '廉贞' }, // 丙
    3: { lu: '太阴', quan: '天同', ke: '天机', ji: '巨门' }, // 丁
    4: { lu: '贪狼', quan: '太阴', ke: '右弼', ji: '天机' }, // 戊
    5: { lu: '武曲', quan: '贪狼', ke: '天梁', ji: '文曲' }, // 己
    6: { lu: '太阳', quan: '武曲', ke: '太阴', ji: '天同' }, // 庚
    7: { lu: '巨门', quan: '太阳', ke: '文曲', ji: '文昌' }, // 辛
    8: { lu: '天梁', quan: '紫微', ke: '左辅', ji: '武曲' }, // 壬
    9: { lu: '破军', quan: '巨门', ke: '太阴', ji: '贪狼' }  // 癸
  };
  var SIHUA_LABEL = { lu: '化禄', quan: '化权', ke: '化科', ji: '化忌' };

  // ---- 禄存、擎羊、陀罗 ----
  var LUCUN_BY_GAN = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0]; // 甲乙丙丁戊己庚辛壬癸

  // ---- 天魁天钺 ----
  var KUI_YUE_BY_GAN = [
    [1, 7], [0, 8], [11, 9], [11, 9], [1, 7], [0, 8], [1, 7], [6, 2], [5, 3], [5, 3]
  ];

  function buildAuxStars(yearGanIdx, lMonth, hourZhiIdx) {
    var aux = {};
    for (var i = 0; i < 12; i++) aux[i] = [];
    var lucunIdx = LUCUN_BY_GAN[yearGanIdx];
    aux[lucunIdx].push('禄存');
    aux[mod12(lucunIdx + 1)].push('擎羊');
    aux[mod12(lucunIdx - 1)].push('陀罗');

    var kuiYue = KUI_YUE_BY_GAN[yearGanIdx];
    aux[kuiYue[0]].push('天魁');
    aux[kuiYue[1]].push('天钺');

    var zuofu = mod12(4 + (lMonth - 1));
    var youbi = mod12(10 - (lMonth - 1));
    aux[zuofu].push('左辅');
    aux[youbi].push('右弼');

    var wenqu = mod12(4 + hourZhiIdx);
    var wenchang = mod12(10 - hourZhiIdx);
    aux[wenqu].push('文曲');
    aux[wenchang].push('文昌');

    var dijie = mod12(11 + hourZhiIdx);
    var dikong = mod12(11 - hourZhiIdx);
    aux[dijie].push('地劫');
    aux[dikong].push('地空');

    return aux;
  }

  /**
   * 计算完整命盘
   * @param {number} lYear 农历年（与生年干支一致）
   * @param {number} lMonth 农历月 (1-12，闰月按当月处理)
   * @param {number} lDay 农历日 (1-30)
   * @param {number} hour 出生小时 (0-23)
   * @param {string} gender '男' | '女'
   */
  function computeChart(lYear, lMonth, lDay, hour, gender) {
    var hourZhiIdx = Lunar.hourZhiIndex(hour);
    var yearGanIdx = Lunar.yearGanIndex(lYear);
    var yearZhiIdx = Lunar.yearZhiIndex(lYear);

    var lifeIdx = lifePalaceIndex(lMonth, hourZhiIdx);
    var bodyIdx = bodyPalaceIndex(lMonth, hourZhiIdx);

    var lifePalaceGanIdx = palaceGanIndex(yearGanIdx, lifeIdx);
    var nayin = nayinOf(lifePalaceGanIdx, lifeIdx);
    var bureau = BUREAU_BY_ELEMENT[nayin.element];

    var ziweiIdx = locateZiwei(lDay, bureau.num);
    var placement = placeMainStars(ziweiIdx);
    var auxStars = buildAuxStars(yearGanIdx, lMonth, hourZhiIdx);

    var sihua = SIHUA_TABLE[yearGanIdx];
    var starToSihua = {};
    ['lu', 'quan', 'ke', 'ji'].forEach(function (key) {
      starToSihua[sihua[key]] = SIHUA_LABEL[key];
    });

    // 宫位固定于地支；宫名下标 = (命宫地支 - 当前地支) mod 12，对应 PALACE_NAMES
    var palaceList = [];
    for (var z = 0; z < 12; z++) {
      var nameIdx = mod12(lifeIdx - z);
      var ganIdx = palaceGanIndex(yearGanIdx, z);
      var mainStars = placement.stars[z].map(function (name) {
        var entry = { name: name, nature: MAIN_STAR_NATURE[name] || '' };
        if (starToSihua[name]) entry.sihua = starToSihua[name];
        return entry;
      });
      palaceList.push({
        branchIndex: z,
        branchName: DI_ZHI[z],
        stemIndex: ganIdx,
        stemName: TIAN_GAN[ganIdx],
        ganZhi: TIAN_GAN[ganIdx] + DI_ZHI[z],
        palaceName: PALACE_NAMES[nameIdx],
        isLifePalace: z === lifeIdx,
        isBodyPalace: z === bodyIdx,
        mainStars: mainStars,
        auxStars: auxStars[z].slice()
      });
    }
    // 按地支顺序 0-11 排列，供环形展示；同时提供以命宫为起点的顺序
    palaceList.sort(function (a, b) { return a.branchIndex - b.branchIndex; });

    return {
      lYear: lYear, lMonth: lMonth, lDay: lDay, hour: hour, gender: gender,
      yearGanZhi: TIAN_GAN[yearGanIdx] + DI_ZHI[yearZhiIdx],
      yearGanIdx: yearGanIdx, yearZhiIdx: yearZhiIdx,
      bureau: bureau,
      ziweiIdx: ziweiIdx,
      tianfuIdx: placement.tianfuIdx,
      lifePalaceIndex: lifeIdx,
      bodyPalaceIndex: bodyIdx,
      sihua: sihua,
      palaces: palaceList
    };
  }

  function findPalaceByBranch(chart, branchIdx) {
    return chart.palaces[mod12(branchIdx)];
  }

  function findPalaceByName(chart, name) {
    for (var i = 0; i < chart.palaces.length; i++) {
      if (chart.palaces[i].palaceName === name) return chart.palaces[i];
    }
    return null;
  }

  return {
    PALACE_NAMES: PALACE_NAMES,
    computeChart: computeChart,
    findPalaceByBranch: findPalaceByBranch,
    findPalaceByName: findPalaceByName,
    mod12: mod12,
    lifePalaceIndex: lifePalaceIndex,
    bodyPalaceIndex: bodyPalaceIndex,
    locateZiwei: locateZiwei
  };
});
