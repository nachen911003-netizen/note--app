(function () {
  'use strict';

  var HOUR_OPTIONS = [
    { value: 0, label: '子时（23:00–00:59）' },
    { value: 1, label: '丑时（01:00–02:59）' },
    { value: 3, label: '寅时（03:00–04:59）' },
    { value: 5, label: '卯时（05:00–06:59）' },
    { value: 7, label: '辰时（07:00–08:59）' },
    { value: 9, label: '巳时（09:00–10:59）' },
    { value: 11, label: '午时（11:00–12:59）' },
    { value: 13, label: '未时（13:00–14:59）' },
    { value: 15, label: '申时（15:00–16:59）' },
    { value: 17, label: '酉时（17:00–18:59）' },
    { value: 19, label: '戌时（19:00–20:59）' },
    { value: 21, label: '亥时（21:00–22:59）' }
  ];

  // 地支 index -> 4x4 网格 (row, col)，1-indexed
  var GRID_POS = {
    5: { row: 1, col: 1 }, 6: { row: 1, col: 2 }, 7: { row: 1, col: 3 }, 8: { row: 1, col: 4 },
    4: { row: 2, col: 1 }, 9: { row: 2, col: 4 },
    3: { row: 3, col: 1 }, 10: { row: 3, col: 4 },
    2: { row: 4, col: 1 }, 1: { row: 4, col: 2 }, 0: { row: 4, col: 3 }, 11: { row: 4, col: 4 }
  };

  var CN_MONTH = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  var CN_DAY_TEN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function cnDay(d) {
    if (d === 10) return '初十';
    if (d === 20) return '二十';
    if (d === 30) return '三十';
    if (d < 10) return '初' + CN_DAY_TEN[d];
    if (d < 20) return '十' + CN_DAY_TEN[d - 10];
    return '廿' + CN_DAY_TEN[d - 20];
  }
  function cnMonth(m, isLeap) {
    return (isLeap ? '闰' : '') + CN_MONTH[m] + '月';
  }
  function fmtLunar(lunar) {
    return lunar.lYear + '年' + cnMonth(lunar.lMonth, lunar.isLeap) + cnDay(lunar.lDay);
  }
  function fmtSolar(date) {
    return date.y + '-' + String(date.m).padStart(2, '0') + '-' + String(date.d).padStart(2, '0');
  }
  function todayParts() {
    var now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }
  function parseDateInput(value) {
    var parts = value.split('-').map(Number);
    return { y: parts[0], m: parts[1], d: parts[2] };
  }

  var state = { chart: null };

  function init() {
    var hourSelect = document.getElementById('birth-hour');
    HOUR_OPTIONS.forEach(function (opt) {
      var el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      hourSelect.appendChild(el);
    });
    hourSelect.value = 11;

    var categorySelect = document.getElementById('advisor-category');
    Object.keys(Advisor.CATEGORIES).forEach(function (key) {
      var el = document.createElement('option');
      el.value = key;
      el.textContent = Advisor.CATEGORIES[key].label;
      categorySelect.appendChild(el);
    });

    var t = todayParts();
    var todayStr = t.y + '-' + String(t.m).padStart(2, '0') + '-' + String(t.d).padStart(2, '0');
    document.getElementById('fortune-date').value = todayStr;
    document.getElementById('advisor-start').value = todayStr;

    document.getElementById('birth-form').addEventListener('submit', onSubmitBirth);
    document.getElementById('fortune-refresh').addEventListener('click', onRefreshFortune);
    document.getElementById('advisor-run').addEventListener('click', onRunAdvisor);

    document.getElementById('tabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.tab-btn');
      if (!btn) return;
      switchTab(btn.dataset.tab);
    });
  }

  function switchTab(name) {
    document.querySelectorAll('.tab-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + name);
    });
  }

  function onSubmitBirth(e) {
    e.preventDefault();
    var errorEl = document.getElementById('input-error');
    errorEl.hidden = true;
    var dateVal = document.getElementById('birth-date').value;
    if (!dateVal) {
      errorEl.textContent = '请选择出生日期。';
      errorEl.hidden = false;
      return;
    }
    var d = parseDateInput(dateVal);
    var hour = Number(document.getElementById('birth-hour').value);
    var gender = document.querySelector('input[name="gender"]:checked').value;

    try {
      var lunar = LunarCalendar.solar2lunar(d.y, d.m, d.d);
      var chart = ZiWei.computeChart(lunar.lYear, lunar.lMonth, lunar.lDay, hour, gender);
      chart.solarBirth = d;
      chart.lunarBirth = lunar;
      state.chart = chart;
    } catch (err) {
      errorEl.textContent = '排盘失败：' + err.message;
      errorEl.hidden = false;
      return;
    }

    document.getElementById('result-section').hidden = false;
    renderChart(state.chart);
    switchTab('chart');
    document.getElementById('result-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderChart(chart) {
    var summary = document.getElementById('chart-summary');
    var lifePalace = ZiWei.findPalaceByBranch(chart, chart.lifePalaceIndex);
    var items = [
      { label: '阳历生日', value: fmtSolar(chart.solarBirth) },
      { label: '农历生日', value: fmtLunar(chart.lunarBirth) },
      { label: '生年干支', value: chart.yearGanZhi + '年' },
      { label: '五行局', value: chart.bureau.name },
      { label: '命宫', value: lifePalace.branchName + '宫' },
      { label: '身宫', value: ZiWei.findPalaceByBranch(chart, chart.bodyPalaceIndex).branchName + '宫' }
    ];
    summary.innerHTML = items.map(function (it) {
      return '<div class="summary-item"><div class="label">' + it.label + '</div><div class="value">' + it.value + '</div></div>';
    }).join('');

    var grid = document.getElementById('ziwei-grid');
    grid.innerHTML = '';
    chart.palaces.forEach(function (p) {
      var pos = GRID_POS[p.branchIndex];
      var cell = document.createElement('div');
      cell.className = 'palace-cell' + (p.isLifePalace ? ' is-life' : '') + (p.isBodyPalace ? ' is-body' : '');
      cell.style.gridRow = pos.row;
      cell.style.gridColumn = pos.col;

      var starsHtml = p.mainStars.map(function (s) {
        return '<span class="star-chip">' + s.name + (s.sihua ? '<span class="sihua-tag">' + s.sihua[1] + '</span>' : '') + '</span>';
      }).join('') + p.auxStars.map(function (name) {
        return '<span class="star-chip aux">' + name + '</span>';
      }).join('');

      cell.innerHTML =
        '<div class="palace-head"><span class="palace-name">' + p.palaceName + '</span><span class="palace-branch">' + p.ganZhi + '</span></div>' +
        '<div class="palace-stars">' + (starsHtml || '<span class="palace-branch">（空宫）</span>') + '</div>';
      grid.appendChild(cell);
    });

    var center = document.createElement('div');
    center.className = 'grid-center';
    center.style.gridRow = '2 / 4';
    center.style.gridColumn = '2 / 4';
    center.innerHTML = '<div><strong>' + chart.yearGanZhi + '年生</strong>' + chart.bureau.name + ' · ' + chart.gender + '命</div>';
    grid.appendChild(center);
  }

  function onRefreshFortune() {
    if (!state.chart) return;
    var dateVal = document.getElementById('fortune-date').value;
    if (!dateVal) return;
    var d = parseDateInput(dateVal);
    var result = Fortune.getDailyFortune(state.chart, d.y, d.m, d.d);
    renderFortune(result);
  }

  function renderFortune(r) {
    var el = document.getElementById('fortune-result');
    var goodHtml = r.good.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    var avoidHtml = r.avoid.map(function (t) { return '<li>' + t + '</li>'; }).join('');

    var domainCards = Object.keys(r.domainText).filter(function (k) { return r.domainText[k]; }).map(function (k) {
      return '<div class="domain-card"><h4>' + k + '</h4><p>' + r.domainText[k] + '</p></div>';
    }).join('');

    var notesHtml = r.notes.length ? ('<ul class="notes-list">' + r.notes.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul>') : '';

    el.innerHTML =
      '<div class="fortune-score-card">' +
      '<div class="tone-badge">' + r.tone.label + '</div>' +
      '<div>' +
      '<div class="fortune-meta">' + fmtSolar(r.solarDate) + '（农历' + fmtLunar(r.lunarDate) + '）· 流日落于「' + r.transitPalaceName + '」（' + r.transitBranch + '宫）· 综合分数 ' + r.score + '</div>' +
      '<div class="fortune-summary">' + r.tone.summary + '</div>' +
      '</div></div>' +
      (domainCards ? '<div class="domain-grid">' + domainCards + '</div>' : '') +
      '<div class="good-avoid">' +
      '<div class="box good"><h4>今日宜</h4><ul>' + goodHtml + '</ul></div>' +
      '<div class="box avoid"><h4>今日忌</h4><ul>' + avoidHtml + '</ul></div>' +
      '</div>' +
      notesHtml;
  }

  function onRunAdvisor() {
    if (!state.chart) return;
    var category = document.getElementById('advisor-category').value;
    var startVal = document.getElementById('advisor-start').value;
    var rangeDays = Number(document.getElementById('advisor-range').value);
    if (!startVal) return;
    var start = parseDateInput(startVal);
    var rec = Advisor.recommendDates(state.chart, category, start, rangeDays, 5);
    renderAdvisor(rec);
  }

  function renderAdvisor(rec) {
    var el = document.getElementById('advisor-result');
    function card(item, index, isAvoid) {
      var notesHtml = item.notes.length ? ('<div class="notes">' + item.notes.join('；') + '</div>') : '';
      return '<div class="date-card' + (isAvoid ? ' avoid' : '') + '">' +
        '<div class="rank">' + (index + 1) + '</div>' +
        '<div class="date-info"><div class="d">' + fmtSolar(item.date) + '</div><div class="m">农历' + fmtLunar(item.lunar) + ' · ' + item.dayPalaceName + ' · ' + (item.mainStars.join('、') || '空宫') + '</div></div>' +
        '<div class="score-pill">分数 ' + item.score + '</div>' +
        notesHtml +
        '</div>';
    }
    var bestHtml = rec.best.map(function (item, i) { return card(item, i, false); }).join('');
    var worstHtml = rec.worst.map(function (item, i) { return card(item, i, true); }).join('');
    el.innerHTML =
      '<h3 class="section-heading">「' + rec.category.label + '」推荐吉日</h3>' +
      '<div class="date-card-list">' + bestHtml + '</div>' +
      '<h3 class="section-heading">建议避开的日期</h3>' +
      '<div class="date-card-list">' + worstHtml + '</div>';
  }

  document.addEventListener('DOMContentLoaded', init);
})();
