/*global H5P*/
var H5P = H5P || {};

/**
 * Kakooma.
 *
 * A timed Kakooma addition puzzle. Several cells sit around a central cell; in
 * each cell exactly one number is the sum of two of the others, and the learner
 * finds it by clicking the two summands and then their sum. Each cell's answer
 * is carried into the central cell, which becomes the final puzzle. The timer
 * runs until the whole thing is solved.
 */
H5P.Kakooma = (function ($) {

  // Default parameters; merged with whatever the content provides so the type
  // keeps working even if a field is missing from an older content.json.
  var DEFAULTS = {
    intro: '<p>Find the number that is the sum of two others in every cell. The answers fill the centre cell &ndash; solve that too, as fast as you can!</p>',
    shape: '5',
    showShapeSelector: true,
    l10n: {
      startButton: 'Start',
      newPuzzleButton: 'New puzzle',
      shapeLabel: 'Shape:',
      shapePentagon: 'Pentagon (5)',
      shapeHexagon: 'Hexagon (6)',
      shapeHeptagon: 'Heptagon (7)',
      shapeOctagon: 'Octagon (8)',
      timeLabel: 'Time: :time',
      solvedText: 'Solved in :time!'
    }
  };

  // ======================================================================
  //  Puzzle rendering and logic (framework-independent, plain SVG + DOM)
  // ======================================================================

  var SVG_NS = 'http://www.w3.org/2000/svg';

  // Visual constants.
  var GREEN = '#9fc46a';          // centre-cell fill
  var GREEN_STROKE = '#5f7a37';   // centre-cell outline
  var OUTER_STROKE = '#111';      // thick cell outline
  var INNER_STROKE = '#111';      // thin wedge divider lines
  var WEDGE_FILL = '#fff';        // unselected wedge
  var WEDGE_SELECTED = '#bfdbfe'; // selected wedge (blue)
  var WEDGE_WRONG = '#fca5a5';    // wrong guess flash (red)
  var WEDGE_SOLVED = '#86efac';   // correct solution (green)
  var R = 120;                    // circum-radius of every cell

  // ---------- geometry helpers ----------

  // Vertices of a regular polygon, clockwise, first vertex at `startDeg`.
  function polygon(cx, cy, r, startDeg, sides) {
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = ((startDeg + (i * 360) / sides) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  }

  // Reflect point P across the line through A and B.
  function reflect(P, A, B) {
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy;
    const t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len2;
    const proj = [A[0] + t * dx, A[1] + t * dy];
    return [2 * proj[0] - P[0], 2 * proj[1] - P[1]];
  }

  const centroid = (pts) => [
    pts.reduce((s, p) => s + p[0], 0) / pts.length,
    pts.reduce((s, p) => s + p[1], 0) / pts.length,
  ];

  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // ---------- small SVG builders ----------

  function el(name, attrs) {
    const node = document.createElementNS(SVG_NS, name);
    for (const k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) {
        node.setAttribute(k, attrs[k]);
      }
    }
    return node;
  }

  const pointsAttr = (pts) => pts.map((p) => `${p[0]},${p[1]}`).join(' ');

  function svgText(group, pos, str, size, weight) {
    const t = el('text', {
      x: pos[0],
      y: pos[1],
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-size': size,
      'font-weight': weight || '700',
      fill: '#111',
      'pointer-events': 'none', // clicks pass through to the wedge below
    });
    t.textContent = str;
    group.appendChild(t);
    return t;
  }

  // ---------- the cell ----------

  // Builds one cell: a polygon split into wedges, a number in each wedge and a
  // small green polygon at the centre. Returns an API object so callers can fill
  // numbers in later and toggle interactivity (the central cell starts empty and
  // inert, then fills from the outer answers).
  function buildCell(vertices, opts) {
    opts = opts || {};
    const numbers = opts.numbers || null;
    const faceTarget = opts.faceTarget || null;
    const interactive = !!opts.interactive;
    const centerLabel = opts.centerLabel || null;
    const onSolved = opts.onSolved || null;

    const g = el('g', {});
    const c = centroid(vertices);
    const n = vertices.length;

    // One wedge per edge (triangle centre -> vertex i -> vertex i+1), located by
    // the angle of its midpoint around the centroid so placement does not depend
    // on winding. With a faceTarget, index 0 is the wedge facing that point.
    const norm = (a) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const faceAngle = faceTarget
      ? Math.atan2(faceTarget[1] - c[1], faceTarget[0] - c[0])
      : 0;
    const wedges = vertices
      .map((v, i) => {
        const next = vertices[(i + 1) % n];
        const mid = lerp(v, next, 0.5);
        return { a: v, b: next, mid, angle: Math.atan2(mid[1] - c[1], mid[0] - c[0]) };
      })
      .sort((x, y) => norm(x.angle - faceAngle) - norm(y.angle - faceAngle));

    const state = { selected: [], solved: false, interactive, onSolved };

    // Clickable wedge triangles (drawn first so the outline and numbers sit on
    // top). Numbers may be absent initially.
    wedges.forEach((w, i) => {
      w.value = numbers ? numbers[i] : null;
      w.tri = el('polygon', {
        points: pointsAttr([c, w.a, w.b]),
        fill: WEDGE_FILL,
        stroke: INNER_STROKE,
        'stroke-width': 1.5,
        'stroke-linejoin': 'round',
        cursor: interactive ? 'pointer' : 'default',
      });
      w.txt = svgText(g, lerp(c, w.mid, 0.66), w.value == null ? '' : String(w.value), 30);
      w.tri.addEventListener('click', () => onWedgeClick(w, wedges, state));
      g.insertBefore(w.tri, g.firstChild);
    });

    // Thick outer outline on top of the wedge strokes.
    g.appendChild(el('polygon', {
      points: pointsAttr(vertices),
      fill: 'none',
      stroke: OUTER_STROKE,
      'stroke-width': 4,
      'stroke-linejoin': 'round',
      'pointer-events': 'none',
    }));

    // Small green centre polygon (same orientation as the outer one).
    const inner = vertices.map((v) => lerp(c, v, 0.26));
    g.appendChild(el('polygon', {
      points: pointsAttr(inner),
      fill: GREEN,
      stroke: GREEN_STROKE,
      'stroke-width': 2.5,
      'stroke-linejoin': 'round',
      'pointer-events': 'none',
    }));
    if (centerLabel) svgText(g, c, centerLabel, 26, '800');

    return {
      g,
      centroid: c,
      wedges,
      // Reveal a number in a given wedge (used to feed answers into the centre).
      setValue(i, value) {
        wedges[i].value = value;
        wedges[i].txt.textContent = String(value);
      },
      setInteractive(on) {
        state.interactive = on;
        wedges.forEach((w) => w.tri.setAttribute('cursor', on ? 'pointer' : 'default'));
      },
    };
  }

  // ---------- cell interaction ----------

  function fillWedge(w, color) {
    w.tri.setAttribute('fill', color);
  }

  function onWedgeClick(wedge, wedges, state) {
    if (!state.interactive || state.solved) return; // not playable / finished

    const sel = state.selected;
    const pos = sel.indexOf(wedge);

    // Clicking a selected wedge unselects it.
    if (pos !== -1) {
      sel.splice(pos, 1);
      fillWedge(wedge, WEDGE_FILL);
      return;
    }

    if (sel.length >= 3) return; // already have three picks awaiting reset

    sel.push(wedge);
    fillWedge(wedge, WEDGE_SELECTED);
    if (sel.length < 3) return;

    // Three selected: first two are the summands, the third must be their sum.
    const correct = sel[0].value + sel[1].value === sel[2].value;

    if (correct) {
      state.solved = true;
      sel.forEach((w) => fillWedge(w, WEDGE_SOLVED));
      // The two numbers not part of the solution disappear.
      wedges
        .filter((w) => sel.indexOf(w) === -1)
        .forEach((w) => {
          w.txt.setAttribute('visibility', 'hidden');
          w.tri.setAttribute('cursor', 'default');
        });
      if (state.onSolved) state.onSolved(sel[2].value); // sum == the answer
    } else {
      // Flash the wrong pick red, then clear the selection to retry.
      sel.forEach((w) => fillWedge(w, WEDGE_WRONG));
      const wrong = sel.slice();
      state.selected = [];
      setTimeout(() => {
        wrong.forEach((w) => {
          if (state.selected.indexOf(w) === -1 && !state.solved) {
            fillWedge(w, WEDGE_FILL);
          }
        });
      }, 600);
    }
  }

  // ---------- puzzle generation ----------

  const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // How many "summand + summand = sum" solutions exist among `nums`.
  function solutionCount(nums) {
    let count = 0;
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        for (let k = 0; k < nums.length; k++) {
          if (k !== i && k !== j && nums[i] + nums[j] === nums[k]) count++;
        }
      }
    }
    return count;
  }

  // Grow `seed` (the solution triple [a, b, sum]) up to `count` numbers by
  // adding decoys from [lo, hi] one at a time, keeping a candidate only if it
  // does not create a second solution. Returns null if it gets stuck.
  function growWithDecoys(seed, count, lo, hi) {
    const nums = seed.slice();
    let guard = 0;
    while (nums.length < count) {
      if (guard++ > 4000) return null;
      const cand = randInt(lo, hi);
      if (nums.indexOf(cand) !== -1) continue;
      if (solutionCount(nums.concat(cand)) === 1) nums.push(cand);
    }
    return nums;
  }

  // `count` distinct numbers with exactly one "summand + summand = sum". The sum
  // can be constrained so a cell's answer matches a required value.
  function generateNumbers(count, requiredSum) {
    for (;;) {
      let a, b, sum;
      if (requiredSum != null) {
        sum = requiredSum;
        a = randInt(2, sum - 2);
        b = sum - a;
        if (a === b || Math.min(a, b) < sum * 0.25) continue;
      } else {
        a = randInt(3, 20);
        b = randInt(3, 20);
        if (a === b) continue;
        sum = a + b;
      }
      const lo = Math.max(2, Math.min(a, b) - 2);
      const set = growWithDecoys([a, b, sum], count, lo, sum + count + 8);
      if (set) return { numbers: shuffle(set), sum };
    }
  }

  // `count` answer values for the central cell: themselves a valid puzzle, each
  // >= count so every value can be an outer cell's own sum.
  function generateCentralValues(count) {
    for (;;) {
      const a = randInt(count, 2 * count);
      const b = randInt(count, 2 * count);
      if (a === b) continue;
      const sum = a + b;
      const set = growWithDecoys([a, b, sum], count, count, sum + count + 4);
      if (set) return shuffle(set);
    }
  }

  // Index of the central wedge whose outer edge faces point `p`.
  function nearestWedge(cell, p) {
    const c = cell.centroid;
    const want = Math.atan2(p[1] - c[1], p[0] - c[0]);
    const diff = (w) =>
      Math.abs(Math.atan2(Math.sin(w.angle - want), Math.cos(w.angle - want)));
    let best = 0;
    cell.wedges.forEach((w, i) => {
      if (diff(w) < diff(cell.wedges[best])) best = i;
    });
    return best;
  }

  // Draw the whole Kakooma for the given side count. `onComplete` fires once the
  // central (meta) cell is solved. Returns the <svg> element.
  function drawKakooma(sides, onComplete) {
    const svg = el('svg', { xmlns: SVG_NS });
    const all = [];

    const startDeg = ({ 5: -126, 6: 0, 7: -90, 8: -112.5 })[sides];
    const centre = polygon(0, 0, R, startDeg == null ? -90 : startDeg, sides);
    all.push.apply(all, centre);

    const centralValues = generateCentralValues(sides);
    const central = buildCell(centre, {
      numbers: null,
      interactive: false,
      centerLabel: '+',
      onSolved: () => { if (onComplete) onComplete(); },
    });

    const cells = [central];
    let outerSolved = 0;

    // Pentagons/hexagons share edges with the centre; heptagons/octagons would
    // overlap, so push them out into a non-overlapping ring.
    const ring = sides >= 7 ? (R / Math.sin(Math.PI / sides)) * 1.05 : 0;

    for (let i = 0; i < sides; i++) {
      const A = centre[i];
      const B = centre[(i + 1) % sides];
      let outerVerts = centre.map((p) => reflect(p, A, B));

      if (ring) {
        const oc = centroid(outerVerts);
        const d0 = Math.hypot(oc[0], oc[1]);
        const s = ring / d0 - 1;
        outerVerts = outerVerts.map((p) => [p[0] + oc[0] * s, p[1] + oc[1] * s]);
      }
      all.push.apply(all, outerVerts);

      const required = centralValues[i];
      const outer = buildCell(outerVerts, {
        numbers: generateNumbers(sides, required).numbers,
        faceTarget: [0, 0],
        interactive: true,
        onSolved: (answer) => {
          central.setValue(nearestWedge(central, outer.centroid), answer);
          outerSolved += 1;
          if (outerSolved === sides) central.setInteractive(true);
        },
      });
      cells.push(outer);
    }

    cells.slice(1).forEach((p) => svg.appendChild(p.g));
    svg.appendChild(central.g);

    // Fit the viewBox to everything with a little padding.
    const pad = 20;
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const minX = Math.min.apply(Math, xs) - pad;
    const minY = Math.min.apply(Math, ys) - pad;
    const w = Math.max.apply(Math, xs) - minX + pad;
    const h = Math.max.apply(Math, ys) - minY + pad;
    svg.setAttribute('viewBox', `${minX} ${minY} ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.setAttribute('class', 'kk-svg');

    return svg;
  }

  // Format milliseconds as mm:ss.
  function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const mm = String(Math.floor(totalSec / 60));
    const ss = String(totalSec % 60);
    return (mm.length < 2 ? '0' + mm : mm) + ':' + (ss.length < 2 ? '0' + ss : ss);
  }

  // ======================================================================
  //  H5P content type
  // ======================================================================

  /**
   * @param {Object} params Parameters from content.json.
   * @param {number} contentId The H5P content id.
   */
  function Kakooma(params, contentId) {
    H5P.EventDispatcher.call(this);
    this.contentId = contentId;
    this.params = $.extend(true, {}, DEFAULTS, params);
    this.sides = Number(this.params.shape) || 5;
  }

  Kakooma.prototype = Object.create(H5P.EventDispatcher.prototype);
  Kakooma.prototype.constructor = Kakooma;

  /** Fill the placeholders (:name) of a localized string. */
  Kakooma.prototype.t = function (key, vars) {
    let str = this.params.l10n[key] !== undefined ? this.htmlDecode(this.params.l10n[key]) : key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        str = str.split(':' + name).join(String(vars[name]));
      });
    }
    return str;
  };

  /** Decode an HTML-encoded string (labels may be stored encoded). */
  Kakooma.prototype.htmlDecode = function (input) {
    const parsed = new DOMParser().parseFromString(input, 'text/html');
    return parsed.documentElement.textContent;
  };

  /** Attach the activity to the container (called by H5P core). */
  Kakooma.prototype.attach = function ($container) {
    this.$container = $container;
    this.root = $container.get(0);
    this.root.classList.add('h5p-kakooma');
    this.renderStart();
  };

  /** Start screen: intro, optional shape selector, Start button. */
  Kakooma.prototype.renderStart = function () {
    const self = this;
    this.stopTimer();
    this.root.innerHTML = '';
    const screen = hel('div', 'kk-screen kk-start');

    if (this.params.intro) {
      const intro = hel('div', 'kk-intro');
      intro.innerHTML = this.params.intro;
      screen.appendChild(intro);
    }

    this.$shapeSelect = null;
    if (this.params.showShapeSelector) {
      const label = hel('label', 'kk-shape-label');
      label.appendChild(document.createTextNode(this.t('shapeLabel') + ' '));
      const sel = hel('select', 'kk-shape-select');
      [['5', 'shapePentagon'], ['6', 'shapeHexagon'], ['7', 'shapeHeptagon'], ['8', 'shapeOctagon']]
        .forEach(function (pair) {
          const opt = hel('option');
          opt.value = pair[0];
          opt.textContent = self.t(pair[1]);
          if (pair[0] === String(self.sides)) opt.selected = true;
          sel.appendChild(opt);
        });
      this.$shapeSelect = sel;
      label.appendChild(sel);
      screen.appendChild(label);
    }

    const startBtn = hel('button', 'kk-button kk-start-button');
    startBtn.type = 'button';
    startBtn.textContent = this.t('startButton');
    startBtn.addEventListener('click', function () {
      if (self.$shapeSelect) self.sides = Number(self.$shapeSelect.value) || 5;
      self.startRound();
    });
    screen.appendChild(startBtn);

    this.root.appendChild(screen);
    this.trigger('resize');
  };

  /** Play screen: status bar with the timer, the board, and the controls. */
  Kakooma.prototype.startRound = function () {
    const self = this;
    this.stopTimer();
    this.root.innerHTML = '';

    const screen = hel('div', 'kk-screen kk-play');

    const status = hel('div', 'kk-status');
    this.$time = hel('span', 'kk-time');
    status.appendChild(this.$time);
    screen.appendChild(status);

    const board = hel('div', 'kk-board');
    board.appendChild(drawKakooma(this.sides, function () { self.handleSolved(); }));
    screen.appendChild(board);

    this.$controls = hel('div', 'kk-controls');
    screen.appendChild(this.$controls);

    this.root.appendChild(screen);

    this.solved = false;
    this.startMs = Date.now();
    this.renderTime();
    this.timer = setInterval(function () { self.renderTime(); }, 250);
    this.trigger('resize');
  };

  Kakooma.prototype.renderTime = function () {
    if (this.$time) {
      this.$time.textContent = this.t('timeLabel', { time: formatTime(Date.now() - this.startMs) });
    }
  };

  Kakooma.prototype.stopTimer = function () {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  };

  /** The whole puzzle is solved: freeze the time, offer a new puzzle, report. */
  Kakooma.prototype.handleSolved = function () {
    const self = this;
    if (this.solved) return;
    this.solved = true;
    this.stopTimer();

    const finalTime = formatTime(Date.now() - this.startMs);
    this.$time.textContent = this.t('solvedText', { time: finalTime });
    this.$time.classList.add('kk-done');

    const again = hel('button', 'kk-button kk-new-button');
    again.type = 'button';
    again.textContent = this.t('newPuzzleButton');
    again.addEventListener('click', function () { self.renderStart(); });
    this.$controls.appendChild(again);

    this.reportXAPI();
    this.trigger('resize');
  };

  /** Report completion to the LMS via xAPI (full score on completion). */
  Kakooma.prototype.reportXAPI = function () {
    const xAPIEvent = this.createXAPIEventTemplate('completed');
    const def = xAPIEvent.getVerifiedStatementValue(['object', 'definition']);
    def.description = { 'en-US': 'Kakooma' };
    def.type = 'http://adlnet.gov/expapi/activities/cmi.interaction';
    def.interactionType = 'other';
    xAPIEvent.setScoredResult(1, 1, this, true, true);
    this.trigger(xAPIEvent);
  };

  // --- small HTML helper ---

  function hel(tag, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  return Kakooma;

})(H5P.jQuery);
