/*
 * 天文历法计算：儒略日、太阳视黄经（用于二十四节气）、朔（新月，用于农历月份划分）。
 * 采用 Jean Meeus《Astronomical Algorithms》的低精度公式（章 25 太阳位置、章 49 朔望月），
 * 精度约在若干分钟以内，足以支持逐日的农历/节气判断。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.Astro = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var DEG2RAD = Math.PI / 180;

  function sinD(deg) { return Math.sin(deg * DEG2RAD); }
  function cosD(deg) { return Math.cos(deg * DEG2RAD); }
  function norm360(deg) {
    var r = deg % 360;
    if (r < 0) r += 360;
    return r;
  }

  // 公历 -> 儒略日 (UT, 输入为 UTC 年月日及一天中的小时数)
  function toJD(y, m, d, hour) {
    hour = hour || 0;
    var Y = y, M = m;
    if (M <= 2) { Y -= 1; M += 12; }
    var A = Math.floor(Y / 100);
    var B = 2 - A + Math.floor(A / 4);
    var JD = Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + d + B - 1524.5;
    return JD + hour / 24;
  }

  // 儒略日 -> 公历 (返回 UTC 年月日时，浮点日）
  function fromJD(jd) {
    var Z = Math.floor(jd + 0.5);
    var F = jd + 0.5 - Z;
    var A = Z;
    if (Z >= 2299161) {
      var alpha = Math.floor((Z - 1867216.25) / 36524.25);
      A = Z + 1 + alpha - Math.floor(alpha / 4);
    }
    var B = A + 1524;
    var C = Math.floor((B - 122.1) / 365.25);
    var D = Math.floor(365.25 * C);
    var E = Math.floor((B - D) / 30.6001);
    var day = B - D - Math.floor(30.6001 * E) + F;
    var month = (E < 14) ? E - 1 : E - 13;
    var year = (month > 2) ? C - 4716 : C - 4715;
    var dayInt = Math.floor(day);
    var hour = (day - dayInt) * 24;
    return { y: year, m: month, d: dayInt, hour: hour };
  }

  function jdFromDate(y, m, d) {
    // 以本地公历日期的 UTC 中午为基准点，避免时区/取整问题
    return toJD(y, m, d, 12);
  }

  // 太阳视黄经（单位：度，0-360），jd 为儒略日（含 ΔT 影响忽略不计，对天级精度足够）
  function sunApparentLongitude(jd) {
    var T = (jd - 2451545.0) / 36525;
    var L0 = norm360(280.46646 + T * (36000.76983 + 0.0003032 * T));
    var M = norm360(357.52911 + T * (35999.05029 - 0.0001537 * T));
    var C = (1.914602 - T * (0.004817 + 0.000014 * T)) * sinD(M) +
      (0.019993 - 0.000101 * T) * sinD(2 * M) +
      0.000289 * sinD(3 * M);
    var trueLong = L0 + C;
    var omega = 125.04 - 1934.136 * T;
    var apparent = trueLong - 0.00569 - 0.00478 * sinD(omega);
    return norm360(apparent);
  }

  // 求太阳视黄经等于 targetDeg（0-360）且最接近 approxJD 的时刻（儒略日），牛顿迭代
  function findSolarLongitudeJD(targetDeg, approxJD) {
    var jd = approxJD;
    for (var i = 0; i < 8; i++) {
      var lon = sunApparentLongitude(jd);
      var diff = norm360(targetDeg - lon + 180) - 180; // 归一化到 (-180,180]
      if (Math.abs(diff) < 1e-6) break;
      jd += diff / 0.9856; // 太阳每日约移动 0.9856 度
    }
    return jd;
  }

  // 计算某一年附近，太阳黄经为 targetDeg 的儒略日（year 为公历年，用于估算初值）
  function solarTermJD(year, targetDeg) {
    // 以春分(0度)为该年起点估算初值：约在 3 月 20 日前后，儒略日估算式
    var approx = jdFromDate(year, 3, 20) + (targetDeg / 360) * 365.2422;
    return findSolarLongitudeJD(norm360(targetDeg), approx);
  }

  // 更稳健地取「某儒略日附近」指定黄经度数对应的节气儒略日
  function solarTermJDNear(jdGuess, targetDeg) {
    return findSolarLongitudeJD(targetDeg, jdGuess);
  }

  // 朔（新月）的儒略动力学日，k 为相对于 2000-01-06 平朔的朔望月计数
  function newMoonJDE(k) {
    var T = k / 1236.85;
    var T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    var JDE0 = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
    var E = 1 - 0.002516 * T - 0.0000074 * T2;
    var M = norm360(2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3);
    var Mp = norm360(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
    var F = norm360(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
    var Omega = norm360(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);

    var dJDE =
      -0.40720 * sinD(Mp) +
      0.17241 * E * sinD(M) +
      0.01608 * sinD(2 * Mp) +
      0.01039 * sinD(2 * F) +
      0.00739 * E * sinD(Mp - M) -
      0.00514 * E * sinD(Mp + M) +
      0.00208 * E * E * sinD(2 * M) -
      0.00111 * sinD(Mp - 2 * F) -
      0.00057 * sinD(Mp + 2 * F) +
      0.00056 * E * sinD(2 * Mp + M) -
      0.00042 * sinD(3 * Mp) +
      0.00042 * E * sinD(M + 2 * F) +
      0.00038 * E * sinD(M - 2 * F) -
      0.00024 * E * sinD(2 * Mp - M) -
      0.00017 * sinD(Omega) -
      0.00007 * sinD(Mp + 2 * M) +
      0.00004 * sinD(2 * Mp - 2 * F) +
      0.00004 * sinD(3 * M) +
      0.00003 * sinD(Mp + M - 2 * F) +
      0.00003 * sinD(2 * Mp + 2 * F) -
      0.00003 * sinD(Mp + M + 2 * F) +
      0.00003 * sinD(Mp - M + 2 * F) -
      0.00002 * sinD(Mp - M - 2 * F) -
      0.00002 * sinD(3 * Mp + M) +
      0.00002 * sinD(4 * Mp);

    return JDE0 + dJDE;
  }

  // 给定一个儒略日附近，求下一个（或最近的）朔日儒略日
  function nearestNewMoonK(jd) {
    return Math.floor((jd - 2451550.09766) / 29.530588861 - 0.5);
  }

  // 返回覆盖 jd 所在朔望月的起点（新月）在朔望月序号 k 中的位置，
  // 满足 toBeijingDay(newMoonJDE(k)) <= toBeijingDay(jd) < toBeijingDay(newMoonJDE(k+1))
  function newMoonKOnOrBefore(jd) {
    var k = nearestNewMoonK(jd);
    var targetDay = toBeijingDay(jd);
    while (toBeijingDay(newMoonJDE(k)) > targetDay) k -= 1;
    while (toBeijingDay(newMoonJDE(k + 1)) <= targetDay) k += 1;
    return k;
  }

  function newMoonOnOrBefore(jd) {
    return newMoonJDE(newMoonKOnOrBefore(jd));
  }

  // 将 JDE(近似等同 JD，忽略 ΔT 对天级判断的影响) 转为北京时间（UTC+8）当天 0 点对应的儒略日整数
  function toBeijingDay(jd) {
    return Math.floor(jd + 8 / 24 + 0.5);
  }

  return {
    toJD: toJD,
    fromJD: fromJD,
    jdFromDate: jdFromDate,
    sunApparentLongitude: sunApparentLongitude,
    findSolarLongitudeJD: findSolarLongitudeJD,
    solarTermJD: solarTermJD,
    solarTermJDNear: solarTermJDNear,
    newMoonJDE: newMoonJDE,
    nearestNewMoonK: nearestNewMoonK,
    newMoonKOnOrBefore: newMoonKOnOrBefore,
    newMoonOnOrBefore: newMoonOnOrBefore,
    toBeijingDay: toBeijingDay,
    norm360: norm360
  };
});
