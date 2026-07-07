/*
 * 农历（阴历）计算与干支纪法。
 * 农历月份边界由「冬至定月+无中气置闰」规则推算（现行农历自 1645 年沿用至今的定气算法），
 * 底层依赖 astro.js 提供的太阳视黄经与朔（新月）时刻计算，不依赖任何硬编码的年历数据表。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(typeof require !== 'undefined' ? require('./astro.js') : root.Astro);
  } else {
    root.LunarCalendar = factory(root.Astro);
  }
})(typeof window !== 'undefined' ? window : this, function (Astro) {
  'use strict';

  var TIAN_GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var DI_ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

  var yearMonthCache = {}; // key: "dz年份A" -> { months: [{k, jde, day, num, isLeap}], A }

  function jdFromYMD(y, m, d) {
    return Astro.jdFromDate(y, m, d);
  }

  function winterSolsticeJDE(year) {
    return Astro.findSolarLongitudeJD(270, jdFromYMD(year, 12, 21));
  }

  // 判断某朔望月区间 [startJDE, endJDE) 内是否含有「中气」（太阳黄经为 30 的倍数）
  function monthHasZhongqi(startJDE, endJDE) {
    var lon = Astro.sunApparentLongitude(startJDE);
    var nextZhongqiDeg = Math.ceil(lon / 30) * 30;
    if (nextZhongqiDeg <= lon) nextZhongqiDeg += 30;
    nextZhongqiDeg = Astro.norm360(nextZhongqiDeg);
    var zJDE = Astro.findSolarLongitudeJD(nextZhongqiDeg, startJDE + 15);
    // findSolarLongitudeJD 可能收敛到 startJDE 之前一点点（浮点误差），做一次前向修正
    var guardCount = 0;
    while (Astro.toBeijingDay(zJDE) < Astro.toBeijingDay(startJDE) && guardCount < 3) {
      nextZhongqiDeg = Astro.norm360(nextZhongqiDeg + 30);
      zJDE = Astro.findSolarLongitudeJD(nextZhongqiDeg, zJDE + 29);
      guardCount++;
    }
    return Astro.toBeijingDay(zJDE) < Astro.toBeijingDay(endJDE);
  }

  /**
   * 构造以「A 年冬至所在朔望月」为起点的一个完整农历「岁」（12 或 13 个月）
   * A: 冬至所在的公历年份（冬至恒在公历 12 月）
   */
  function buildSuiMonths(A) {
    if (yearMonthCache[A]) return yearMonthCache[A];

    var dz0 = winterSolsticeJDE(A);
    var dz1 = winterSolsticeJDE(A + 1);

    var k0 = Astro.newMoonKOnOrBefore(dz0);
    var k1 = Astro.newMoonKOnOrBefore(dz1);

    var kCount = k1 - k0; // 12 = 平年（12个月），13 = 闰年（13个月）
    var isLeapSui = kCount === 13;

    var newMoons = [];
    for (var i = 0; i <= kCount; i++) {
      newMoons.push(Astro.newMoonJDE(k0 + i));
    }

    var leapPos = -1;
    if (isLeapSui) {
      for (var p = 1; p < kCount - 1; p++) {
        if (!monthHasZhongqi(newMoons[p], newMoons[p + 1])) {
          leapPos = p;
          break;
        }
      }
    }

    var months = [];
    var currentNum = 11;
    for (var pos = 0; pos < kCount; pos++) {
      var isLeap = false;
      if (pos === 0) {
        currentNum = 11;
      } else if (isLeapSui && pos === leapPos) {
        isLeap = true; // number stays the same as previous month
      } else {
        currentNum = (currentNum % 12) + 1;
      }
      months.push({
        num: currentNum,
        isLeap: isLeap,
        startJDE: newMoons[pos],
        endJDE: newMoons[pos + 1],
        startDay: Astro.toBeijingDay(newMoons[pos]),
        endDay: Astro.toBeijingDay(newMoons[pos + 1]),
        lYear: currentNum >= 11 ? A : A + 1
      });
    }

    var result = { A: A, months: months, dz0: dz0, dz1: dz1 };
    yearMonthCache[A] = result;
    return result;
  }

  function getMonthsCoveringDay(beijingDay) {
    // 先猜测冬至年份 A（目标日期所在公历年，或前一年），逐步修正直到目标落在区间内
    var guessYear = Astro.fromJD(beijingDay).y;
    for (var delta = -2; delta <= 2; delta++) {
      var A = guessYear + delta;
      var sui = buildSuiMonths(A);
      if (beijingDay >= Astro.toBeijingDay(sui.dz0) && beijingDay < Astro.toBeijingDay(sui.dz1)) {
        return sui;
      }
    }
    throw new Error('无法定位农历区间: beijingDay=' + beijingDay);
  }

  /** 公历 -> 农历 */
  function solar2lunar(y, m, d) {
    var jd = jdFromYMD(y, m, d);
    var beijingDay = Astro.toBeijingDay(jd);
    var sui = getMonthsCoveringDay(beijingDay);
    for (var i = 0; i < sui.months.length; i++) {
      var mo = sui.months[i];
      if (beijingDay >= mo.startDay && beijingDay < mo.endDay) {
        return {
          lYear: mo.lYear,
          lMonth: mo.num,
          lDay: beijingDay - mo.startDay + 1,
          isLeap: mo.isLeap,
          monthDays: mo.endDay - mo.startDay
        };
      }
    }
    throw new Error('农历换算失败: ' + y + '-' + m + '-' + d);
  }

  /** 农历 -> 公历（返回 {y,m,d}） */
  function lunar2solar(lYear, lMonth, lDay, isLeap) {
    // 正月-十月属于 lYear（对应冬至年份 A=lYear-1），十一/十二月属于 lYear（对应冬至年份 A=lYear）
    var A = lMonth >= 11 ? lYear : lYear - 1;
    var sui = buildSuiMonths(A);
    for (var i = 0; i < sui.months.length; i++) {
      var mo = sui.months[i];
      if (mo.num === lMonth && !!mo.isLeap === !!isLeap) {
        var beijingDay = mo.startDay + lDay - 1;
        var solar = Astro.fromJD(beijingDay - 8 / 24);
        return { y: solar.y, m: solar.m, d: Math.round(solar.d) };
      }
    }
    throw new Error('找不到对应农历月份: ' + lYear + '年' + (isLeap ? '闰' : '') + lMonth + '月');
  }

  function lYearDays(lYear) {
    var days = 0;
    var suiA = buildSuiMonths(lYear - 1);
    var suiB = buildSuiMonths(lYear);
    suiA.months.forEach(function (mo) { if (mo.lYear === lYear) days += (mo.endDay - mo.startDay); });
    suiB.months.forEach(function (mo) { if (mo.lYear === lYear) days += (mo.endDay - mo.startDay); });
    return days;
  }

  function leapMonthOf(lYear) {
    var suiA = buildSuiMonths(lYear - 1);
    var found = 0;
    suiA.months.forEach(function (mo) { if (mo.lYear === lYear && mo.isLeap) found = mo.num; });
    var suiB = buildSuiMonths(lYear);
    suiB.months.forEach(function (mo) { if (mo.lYear === lYear && mo.isLeap) found = mo.num; });
    return found;
  }

  // ---- 干支纪法 ----

  function yearGanZhi(lYear) {
    var idx = ((lYear - 4) % 60 + 60) % 60;
    return TIAN_GAN[idx % 10] + DI_ZHI[idx % 12];
  }

  function yearGanIndex(lYear) {
    return ((lYear - 4) % 10 + 10) % 10;
  }

  function yearZhiIndex(lYear) {
    return ((lYear - 4) % 12 + 12) % 12;
  }

  // 日干支：儒略日整数（北京时间当天 0 点所在儒略日）+ 偏移量对 60 取模
  // 2000-01-01（北京时间）为「戊午」日，序号 54（0=甲子）；以此为锚点更贴近现代常用参照
  function dayGanZhiIndex(y, m, d) {
    var jd = jdFromYMD(y, m, d);
    var beijingDay = Astro.toBeijingDay(jd);
    var anchorDay = Astro.toBeijingDay(jdFromYMD(2000, 1, 1));
    var idx = ((54 + (beijingDay - anchorDay)) % 60 + 60) % 60;
    return idx;
  }

  function dayGanZhi(y, m, d) {
    var idx = dayGanZhiIndex(y, m, d);
    return TIAN_GAN[idx % 10] + DI_ZHI[idx % 12];
  }

  var HOUR_GAN_START = [0, 2, 4, 6, 8]; // 甲己->甲子时起；乙庚->丙子时起；丙辛->戊子时起；丁壬->庚子时起；戊癸->壬子时起
  function hourZhiIndex(hour) {
    var h = ((hour % 24) + 24) % 24;
    return Math.floor(((h + 1) % 24) / 2);
  }

  function hourGanZhi(dayGanIdx, hour) {
    var zhiIdx = hourZhiIndex(hour);
    var startGan = HOUR_GAN_START[dayGanIdx % 5];
    var ganIdx = (startGan + zhiIdx) % 10;
    return { ganIdx: ganIdx, zhiIdx: zhiIdx, text: TIAN_GAN[ganIdx] + DI_ZHI[zhiIdx] };
  }

  // ---- 节气（用于八字年柱/月柱以「节」划分，而非农历月） ----

  var JIE_DEGREES = [315, 345, 15, 45, 75, 105, 135, 165, 195, 225, 255, 285]; // 立春起
  var JIE_NAMES = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒'];

  function findJieBoundary(jd) {
    // 返回 <= jd 的最近一个「节」的 {deg, jde, zhiIndex}，zhiIndex: 寅=2 起算
    var lon = Astro.sunApparentLongitude(jd);
    // 找到 <= lon 的最近一个属于 JIE_DEGREES 的角度（315起步、每30度一个节）
    var relative = Astro.norm360(lon - 315);
    var stepIndex = Math.floor(relative / 30);
    var deg = Astro.norm360(315 + stepIndex * 30);
    var approx = jd - (relative - stepIndex * 30) / 0.9856;
    var jde = Astro.findSolarLongitudeJD(deg, approx);
    if (Astro.toBeijingDay(jde) > Astro.toBeijingDay(jd)) {
      stepIndex -= 1;
      deg = Astro.norm360(315 + stepIndex * 30);
      jde = Astro.findSolarLongitudeJD(deg, jde - 29);
    }
    var zhiIndex = (2 + stepIndex) % 12;
    if (zhiIndex < 0) zhiIndex += 12;
    return { deg: deg, jde: jde, zhiIndex: zhiIndex, stepIndex: stepIndex };
  }

  /** 八字年柱：以「立春」为界 */
  function baziYear(y, m, d) {
    var jd = jdFromYMD(y, m, d);
    var lichunThisYear = Astro.findSolarLongitudeJD(315, jdFromYMD(y, 2, 4));
    if (Astro.toBeijingDay(jd) < Astro.toBeijingDay(lichunThisYear)) {
      return y - 1;
    }
    return y;
  }

  /** 八字月柱：以「节」为界，返回 {ganIdx, zhiIdx, text} */
  function baziMonth(y, m, d) {
    var jd = jdFromYMD(y, m, d);
    var boundary = findJieBoundary(jd);
    var by = baziYear(y, m, d);
    var yGanIdx = yearGanIndex(by);
    var MONTH_GAN_START = [2, 4, 6, 8, 0]; // 甲己年->丙寅月起
    var startGan = MONTH_GAN_START[yGanIdx % 5];
    var ganIdx = (startGan + boundary.stepIndex) % 10;
    if (ganIdx < 0) ganIdx += 10;
    return { ganIdx: ganIdx, zhiIdx: boundary.zhiIndex, text: TIAN_GAN[ganIdx] + DI_ZHI[boundary.zhiIndex] };
  }

  return {
    TIAN_GAN: TIAN_GAN,
    DI_ZHI: DI_ZHI,
    ZODIAC: ZODIAC,
    solar2lunar: solar2lunar,
    lunar2solar: lunar2solar,
    lYearDays: lYearDays,
    leapMonthOf: leapMonthOf,
    yearGanZhi: yearGanZhi,
    yearGanIndex: yearGanIndex,
    yearZhiIndex: yearZhiIndex,
    dayGanZhi: dayGanZhi,
    dayGanZhiIndex: dayGanZhiIndex,
    hourZhiIndex: hourZhiIndex,
    hourGanZhi: hourGanZhi,
    baziYear: baziYear,
    baziMonth: baziMonth,
    winterSolsticeJDE: winterSolsticeJDE
  };
});
