/* Binder on the web. No network calls, no cookies, no tracking. The only
   thing stored is the answer sheet, in this browser's local storage. */
(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var KEY = 'binder-answer-sheet-v1';
  var memory = {};

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (error) {
      return memory;
    }
  }

  function save(marks) {
    memory = marks;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(marks));
    } catch (error) {
      /* Private mode or storage turned off: the sheet lasts for this page. */
    }
  }

  var marks = load();

  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  // ----- A question -----

  function settle(question, pick, quiet) {
    var buttons = question.querySelectorAll('.choice');
    var right = false;
    each(buttons, function (button) {
      var isKey = button.hasAttribute('data-key');
      var isPick = button.getAttribute('data-c') === String(pick);
      button.disabled = true;
      if (isKey) { button.classList.add('is-key'); }
      if (isPick) {
        if (!quiet) { button.classList.add('is-pick'); }
        button.setAttribute('aria-pressed', 'true');
        if (isKey) { right = true; } else { button.classList.add('is-miss'); }
      }
      var bubble = button.querySelector('.bubble');
      if (isKey) { bubble.textContent = '✓'; }
      else if (isPick) { bubble.textContent = '✕'; }
    });
    question.classList.add('done');
    question.classList.toggle('missed', !right);
    var verdict = question.querySelector('.verdict');
    if (verdict) { verdict.textContent = right ? 'Correct' : 'Not quite'; }
    var why = question.querySelector('.why');
    if (why) { why.open = true; }
    return right;
  }

  function wire(question) {
    var id = question.getAttribute('data-id');
    each(question.querySelectorAll('.choice'), function (button) {
      button.addEventListener('click', function () {
        if (question.classList.contains('done')) { return; }
        var pick = button.getAttribute('data-c');
        var right = settle(question, pick, false);
        marks[id] = { p: Number(pick), r: right ? 1 : 0 };
        save(marks);
        refresh();
        var live = question.querySelector('.why-body');
        if (live) { live.setAttribute('tabindex', '-1'); }
        document.dispatchEvent(new CustomEvent('binder:answered', { detail: { id: id, right: right } }));
      });
    });
    // Without the script the answer sits behind "Show the answer". With it,
    // the answer appears once a bubble is marked (see .js .why in the styles).
    var why = question.querySelector('.why');
    if (why) { why.open = false; }
  }

  // ----- The answer sheet -----

  function refresh() {
    var right = 0;
    var answered = 0;
    Object.keys(marks).forEach(function (id) {
      answered += 1;
      if (marks[id].r) { right += 1; }
    });
    each(document.querySelectorAll('.sb[data-q]'), function (bubble) {
      var mark = marks[bubble.getAttribute('data-q')];
      bubble.classList.toggle('is-right', !!mark && mark.r === 1);
      bubble.classList.toggle('is-missed', !!mark && mark.r === 0);
      var base = bubble.getAttribute('data-label');
      if (base) {
        bubble.setAttribute('aria-label', base + (mark ? (mark.r ? ', answered correctly' : ', missed') : ', not answered'));
      }
    });
    each(document.querySelectorAll('[data-tally]'), function (node) {
      var total = Number(node.getAttribute('data-tally'));
      if (!answered) {
        node.textContent = 'Nothing marked yet. ' + total + ' questions are open on this site.';
      } else {
        node.textContent = right + ' of ' + answered + ' answered correctly. ' + (total - answered) + ' still open on this site.';
      }
    });
    each(document.querySelectorAll('[data-row]'), function (node) {
      var ids = node.getAttribute('data-row').split(' ');
      var done = 0;
      ids.forEach(function (id) { if (marks[id]) { done += 1; } });
      node.textContent = done ? done + ' of ' + ids.length : '';
    });
    each(document.querySelectorAll('[data-erase]'), function (button) {
      button.hidden = answered === 0;
    });
    each(document.querySelectorAll('[data-result]'), function (box) {
      var ids = box.getAttribute('data-result').split(' ');
      var done = 0;
      var good = 0;
      ids.forEach(function (id) {
        if (marks[id]) { done += 1; good += marks[id].r; }
      });
      box.classList.toggle('is-on', done === ids.length);
      var score = box.querySelector('[data-score]');
      if (score) { score.textContent = good + ' of ' + ids.length; }
      var percent = box.querySelector('[data-percent]');
      if (percent) { percent.textContent = Math.round(100 * good / ids.length) + ' percent'; }
    });
  }

  each(document.querySelectorAll('[data-erase]'), function (button) {
    button.addEventListener('click', function () {
      if (!window.confirm('Erase every mark on your answer sheet in this browser?')) { return; }
      marks = {};
      save(marks);
      window.location.reload();
    });
  });

  // ----- One question at a time -----

  function deck(node) {
    var questions = node.querySelectorAll('.q');
    if (!questions.length) { return; }
    var next = node.querySelector('[data-next]');
    var count = node.querySelector('[data-count]');
    var index = 0;
    // Start at the first question of this set that is still open.
    for (var i = 0; i < questions.length; i += 1) {
      if (!marks[questions[i].getAttribute('data-id')]) { index = i; break; }
      index = i + 1;
    }

    function show() {
      if (index >= questions.length) {
        each(questions, function (question) { question.classList.remove('is-current'); });
        node.classList.add('is-over');
        return;
      }
      each(questions, function (question, position) {
        question.classList.toggle('is-current', position === index);
      });
      var current = questions[index];
      count.textContent = 'Question ' + (index + 1) + ' of ' + questions.length;
      next.disabled = !current.classList.contains('done');
      next.textContent = index === questions.length - 1 ? 'See your result' : 'Next question';
    }

    next.addEventListener('click', function () {
      index += 1;
      show();
      if (index >= questions.length) {
        var end = node.querySelector('.deck-end h2');
        if (end) { end.setAttribute('tabindex', '-1'); end.focus({ preventScroll: true }); }
        if (node.getBoundingClientRect().top < 0) { node.scrollIntoView({ block: 'start' }); }
      }
      if (index < questions.length) {
        var stem = questions[index].querySelector('.q-stem');
        if (stem) { stem.setAttribute('tabindex', '-1'); stem.focus({ preventScroll: true }); }
        var top = node.getBoundingClientRect().top;
        if (top < 0) { node.scrollIntoView({ block: 'start' }); }
      }
    });
    document.addEventListener('binder:answered', function () { show(); });
    var again = node.querySelector('[data-again]');
    if (again) {
      again.addEventListener('click', function () {
        each(questions, function (question) { delete marks[question.getAttribute('data-id')]; });
        save(marks);
        window.location.reload();
      });
    }
    node.classList.add('is-live');
    show();
  }

  each(document.querySelectorAll('.q'), function (question) {
    wire(question);
    var mark = marks[question.getAttribute('data-id')];
    if (mark) { settle(question, mark.p, true); }
  });
  each(document.querySelectorAll('.deck'), deck);
  refresh();
})();
