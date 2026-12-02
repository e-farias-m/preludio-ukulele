(function () {
  'use strict';

  var SONG_SPEED_KEY = 'preludioUkuleleSongSpeed';
  var THEME_KEY = 'preludioUkuleleTheme';
  var NAME_KEY = 'preludioUkuleleName';
  var SPEED_MIN = 0.5;
  var SPEED_MAX = 1.0;
  var SPEED_STEP = 0.1;

  var APP = {
    screen: 'map',
    lessonId: null,
    phase: 'present',
    quiz: null,
    wrongCount: 0,
    lastStars: 0,
    lastXp: 0,
    lastWasFirst: false,
    tourSlide: 0,
    drill: null,
    showReference: null,
    micGatePassed: false,
    gateBypassed: false,
    countTimers: [],
    countActive: false,
    countBus: null,
    songSpeed: getSavedSongSpeed(),
    song: {
      active: false,
      finished: false,
      lessonId: null,
      bus: null,
      raf: null,
      startAt: 0,
      songStart: 0,
      beatSec: 0,
      totalBeats: 0,
      beatsPerBar: 4,
      lastBeat: -1,
      noteStarts: null,
      noteDurations: null
    },
    countIn: {
      active: false,
      done: false,
      raf: null,
      bus: null,
      startAt: 0,
      beatSec: 0,
      lastBeat: -1
    }
  };

  function getSavedSongSpeed() {
    try {
      var v = parseFloat(localStorage.getItem(SONG_SPEED_KEY));
      if (v >= SPEED_MIN && v <= SPEED_MAX) return Math.round(v * 10) / 10;
    } catch (e) { /* ignore */ }
    return 0.8;
  }
  function setSavedSongSpeed(v) {
    try { localStorage.setItem(SONG_SPEED_KEY, String(v)); } catch (e) { /* ignore */ }
  }
  function clampSpeed(v) {
    return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(v * 10) / 10));
  }

  function getSavedTheme() {
    try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; }
    catch (e) { return 'light'; }
  }
  function logoSrc() { return getSavedTheme() === 'dark' ? 'logo-dark.svg' : 'logo.svg'; }

  function getStudentName() {
    try { return String(localStorage.getItem(NAME_KEY) || '').trim(); }
    catch (e) { return ''; }
  }
  function renderStudentCard(name) {
    var xp = Progress.getXp();
    var level = Progress.getLevel();
    var streak = Progress.getStreak();
    var pct = xp % 100;
    var streakHtml = streak > 0
      ? '<span class="student-stat student-stat-streak">🔥 ' + streak + '-day streak</span>'
      : '<span class="student-stat">' + t('Practice today to start a streak!') + '</span>';
    return '<div class="student-card">'
      + '<div class="student-avatar" aria-hidden="true">' + esc((name || '').charAt(0).toUpperCase() || '♪') + '</div>'
      + '<div class="student-details">'
      + '<div class="student-name-row"><span class="student-name">' + esc(name) + '</span><span class="student-level">' + t('Level') + ' ' + level + '</span></div>'
      + '<div class="student-stats">' + streakHtml + '<span class="student-stat">★ ' + xp + ' XP</span></div>'
      + '<div class="level-bar-track"><div class="level-bar-fill" style="width:' + pct + '%"></div></div>'
      + '</div></div>';
  }

  function setStudentName(value) {
    try { localStorage.setItem(NAME_KEY, String(value || '').trim().slice(0, 50)); }
    catch (e) { /* storage unavailable — fail silently */ }
  }

  function setTheme(theme) {
    var value = theme === 'dark' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, value); } catch (e) { /* ignore */ }
    document.documentElement.setAttribute('data-theme', value);
  }
  function applySavedTheme() { setTheme(getSavedTheme()); }

  var installPrompt = null;

  function t(s) { return (typeof window.t === 'function') ? window.t(s) : s; }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function appEl() { return document.getElementById('app'); }
  function flatLessons() { return CURRICULUM.flatLessons || []; }
  function lessonById(id) {
    var list = flatLessons();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function isChord(lesson) { return !!lesson && lesson.type === 'chord'; }
  function isSong(lesson) { return !!lesson && lesson.type === 'song'; }
  function lessonTitle(lesson) {
    if (!lesson) return '';
    return isChord(lesson) ? lesson.title : t(lesson.title);
  }
  function lessonIcon(lesson) {
    if (lesson && lesson.type === 'parts') return '🧩';
    if (isChord(lesson)) return lesson.chord;
    if (isSong(lesson)) return '♫';
    return t(lesson.note);
  }
  function lessonIconClass(lesson) {
    if (lesson && lesson.type === 'parts') return 'note';
    return isChord(lesson) ? 'chord' : (isSong(lesson) ? 'song' : 'note');
  }

  function starsHtml(n) {
    var html = '<span class="stars" role="img" aria-label="' + n + ' / 3 stars">';
    for (var i = 0; i < 3; i++) html += '<span class="' + (i < n ? 'filled' : 'empty') + '" aria-hidden="true">★</span>';
    return html + '</span>';
  }

  function lockSvg() {
    return '<svg class="lock-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  }

  function render(keepScroll) {
    var app = appEl();
    if (!app) return;
    var skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = t('Skip to content');
    var fixedLogo = document.getElementById('app-logo-fixed');
    if (fixedLogo) {
      fixedLogo.style.display = (APP.screen === 'map' || APP.screen === 'first-sound' || APP.screen === 'ready' || APP.screen === 'parts' || APP.screen === 'drill-list' || APP.screen === 'drill') ? 'none' : 'block';
      var src = logoSrc();
      if (fixedLogo.getAttribute('src') !== src) fixedLogo.setAttribute('src', src);
    }
    if (APP.screen === 'map') app.innerHTML = renderMap();
    else if (APP.screen === 'lesson') app.innerHTML = renderLesson();
    else if (APP.screen === 'first-sound') app.innerHTML = renderFirstSound();
    else if (APP.screen === 'ready') app.innerHTML = renderReady();
    else if (APP.screen === 'parts') app.innerHTML = renderParts();
    else if (APP.screen === 'drill-list') app.innerHTML = renderDrillList();
    else if (APP.screen === 'drill') app.innerHTML = renderDrill();
    else if (APP.screen === 'settings') app.innerHTML = renderSettings();
    else if (APP.screen === 'hub') app.innerHTML = Practice.renderHub();
    else if (APP.screen === 'listen') app.innerHTML = Practice.renderListen();
    else if (APP.screen === 'game') app.innerHTML = Practice.renderGame();
    else if (APP.screen === 'report') app.innerHTML = renderReport();
    else if (APP.screen === 'digest') app.innerHTML = renderDigest();
    else if (APP.screen === 'song-library') app.innerHTML = renderSongLibrary();
    else if (APP.screen === 'tour') app.innerHTML = renderTour();
    if (APP.showReference) app.innerHTML += renderReferenceOverlay();
    if (!keepScroll) window.scrollTo(0, 0);
  }

  // ── ADAPTIVE PLAN ────────────────────────────────────────────────────
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function weakestLesson(type) {
    var list = flatLessons().filter(function (l) {
      return l.type === type && Progress.isCompleted(l.id);
    });
    if (!list.length) return null;
    var scored = list.map(function (l) {
      var key = type === 'chord' ? l.chord : l.id;
      var skill = Progress.getSkill(key);
      var acc = skill && skill.total ? skill.correct / skill.total : 0.6;
      return { lesson: l, acc: acc, total: skill ? skill.total : 0 };
    });
    scored.sort(function (a, b) { return a.acc - b.acc || b.total - a.total; });
    return scored[0].lesson;
  }
  function planReason(lesson) {
    var key = lesson.type === 'chord' ? lesson.chord : lesson.id;
    var skill = Progress.getSkill(key);
    var acc = skill && skill.total ? skill.correct / skill.total : 0.6;
    return acc < 0.7 ? 'Shaky — needs review' : 'Keep it fresh';
  }
  function buildPlan() {
    var items = [];
    var note = weakestLesson('note');
    if (note) items.push({ id: 'review-note', kind: 'lesson', ref: note.id, reason: planReason(note), done: false });
    var chord = weakestLesson('chord');
    if (chord) items.push({ id: 'review-chord', kind: 'lesson', ref: chord.id, reason: planReason(chord), done: false });
    if (Progress.getLearnedCount('note') >= 2 || Progress.getLearnedCount('chord') >= 2) {
      var mode = Progress.getGameBest('note') <= Progress.getGameBest('chord') ? 'note' : 'chord';
      items.push({ id: 'sprint-' + mode, kind: 'game', ref: mode, reason: 'Build speed', done: false });
    }
    var song = flatLessons().filter(function (l) {
      return l.type === 'song' && !Progress.isCompleted(l.id) && Progress.isUnlocked(l.id);
    })[0];
    if (song) items.push({ id: 'song-' + song.id, kind: 'lesson', ref: song.id, reason: 'Apply your notes', done: false });
    return { date: todayKey(), items: items, bonus: false };
  }
  function getPlan() {
    var plan = Progress.getPlan();
    if (!plan || plan.date !== todayKey() || !Array.isArray(plan.items)) {
      plan = buildPlan();
      Progress.setPlan(plan);
    }
    return plan;
  }
  function savePlan(plan) { Progress.setPlan(plan); }
  function markPlanDone(matcher) {
    var plan = getPlan();
    var changed = false;
    plan.items.forEach(function (item) {
      if (!item.done && matcher(item)) { item.done = true; changed = true; }
    });
    if (!changed) return;
    if (plan.items.every(function (item) { return item.done; }) && !plan.bonus) {
      plan.bonus = true;
      Progress.addXp(20);
      showToast(t('Plan complete!'));
    }
    savePlan(plan);
  }
  function planLabel(item) {
    if (item.kind === 'game') return t(item.ref === 'note' ? 'Note sprint' : 'Chord sprint');
    var lesson = lessonById(item.ref);
    if (!lesson) return '';
    if (lesson.type === 'song') return t('Play {name}').replace('{name}', lessonTitle(lesson));
    return t('Review {name}').replace('{name}', lessonTitle(lesson));
  }
  function showToast(message) {
    var node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2800);
  }
  function announceBadges(ids) {
    if (!ids || !ids.length) return;
    setTimeout(function () {
      showToast(t('Badge earned: {name}').replace('{name}', t(BADGE_LABELS[ids[0]])));
    }, 350);
  }

  // ── INSTRUMENT READY CHAPTERS ───────────────────────────────────────────
  var READY_UI = {"careTitle":["Instrument care","Cuidados com o instrumento","Entretien de l'instrument"],"readyLabel":["Get ready","Preparar","Préparer"],"readyCardTitle":["Get your instrument ready","Prepare seu instrumento","Préparez votre instrument"],"readyCardSub":["Assembly and simple care, before your first sound.","Montagem e cuidados simples, antes do primeiro som.","Montage et entretien simple, avant le premier son."],"readyDone":["Done","Concluído","Terminé"],"imReady":["I'm ready","Estou pronto","Je suis prêt"],"replay":["Replay","Repetir","Recommencer"],"xpAward":["Nice work! +10 XP","Bom trabalho! +10 XP","Bravo ! +10 XP"],"back":["Back","Voltar","Retour"]};
  var READY_CHAPTERS = {"ukulele":{"title":["Get your ukulele ready","Prepare seu ukulele","Préparez votre ukulélé"],"steps":[["Check it over","Look at the body, neck and strings. Nothing should be loose, sharp or buzzing.","Verifique tudo","Olhe o corpo, o braço e as cordas. Nada deve estar solto, cortante ou com zumbido.","Vérifiez l'instrument","Regardez le corps, le manche et les cordes. Rien ne doit être lâche, tranchant ou bourdonner."],["Tune G–C–E–A","Use a tuner and bring each string up slowly to pitch.","Afine G–C–E–A","Use um afinador e leve cada corda ao tom devagar.","Accordez G–C–E–A","Utilisez un accordeur et montez chaque corde jusqu'à la hauteur voulue."],["Hold it gently","Rest the body against you, neck pointing away, and strum with a thumb or soft pick.","Segure com leveza","Apoie o corpo em você, com o braço apontando para fora, e rasgue com o polegar ou uma palheta macia.","Tenez-le doucement","Appuyez le corps contre vous, le manche pointé vers l'extérieur, et grattez avec le pouce ou un médiator souple."],["Wipe it down","After playing, wipe the strings and body with a soft dry cloth.","Limpe depois de tocar","Depois de tocar, limpe as cordas e o corpo com um pano macio e seco.","Essuyez après le jeu","Après avoir joué, essuyez les cordes et le corps avec un chiffon doux et sec."],["Store it well","Keep it in its case, away from heat and damp. For long storage, loosen the strings a little.","Guarde bem","Guarde na capa, longe de calor e umidade. Para guardar por muito tempo, afrouxe um pouco as cordas.","Rangez-le bien","Gardez-le dans son étui, à l'écart de la chaleur et de l'humidité. Pour un long stockage, détendez un peu les cordes."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"soprano-recorder":{"title":["Recorder","Flauta doce","Flûte à bec"],"steps":[["Check the joints","Plastic joints should slide together smoothly — never force them.","Verifique as juntas","As juntas de plástico devem encaixar sem esforço — nunca force.","Vérifiez les jointures","Les jointures en plastique doivent s'assembler facilement — ne forcez jamais."],["Join head to body","Hold each piece close to your hands, line up the holes, and twist gently.","Una a cabeça ao corpo","Segure cada peça perto das mãos, alinhe os furos e gire com cuidado.","Assemblez la tête et le corps","Tenez chaque pièce près de vos mains, alignez les trous et tournez doucement."],["Fit the foot joint","Align its small hole with the others and press it home gently.","Encaixe a junção do pé","Alinhe o pequeno furo com os outros e pressione com cuidado.","Installez le pied","Alignez son petit trou avec les autres et enfoncez doucement."],["Play warm, not hot","Warm the air with your breath; blow gently and cover holes fully.","Toque com ar quente","Aqueça o ar com a respiração; sopre suavemente e tampe bem os furos.","Jouez avec un air chaud","Réchauffez l'air avec votre souffle; soufflez doucement et bouchez bien les trous."],["Swab and dry","After playing, swab the bore and let the joints dry before storing.","Limpe e seque","Depois de tocar, limpe o interior e deixe as juntas secarem antes de guardar.","Nettoyez et séchez","Après le jeu, nettoyez le tube et laissez sécher les jointures avant de ranger."]],"care":["Plastic recorders need little care: keep them clean and dry.","Flautas doces de plástico exigem poucos cuidados: mantenha-as limpas e secas.","Les flûtes à bec en plastique demandent peu d'entretien : gardez-les propres et sèches."]},"alto-recorder":{"title":["Recorder","Flauta doce","Flûte à bec"],"steps":[["Check the joints","Plastic joints should slide together smoothly — never force them.","Verifique as juntas","As juntas de plástico devem encaixar sem esforço — nunca force.","Vérifiez les jointures","Les jointures en plastique doivent s'assembler facilement — ne forcez jamais."],["Join head to body","Hold each piece close to your hands, line up the holes, and twist gently.","Una a cabeça ao corpo","Segure cada peça perto das mãos, alinhe os furos e gire com cuidado.","Assemblez la tête et le corps","Tenez chaque pièce près de vos mains, alignez les trous et tournez doucement."],["Fit the foot joint","Align its small hole with the others and press it home gently.","Encaixe a junção do pé","Alinhe o pequeno furo com os outros e pressione com cuidado.","Installez le pied","Alignez son petit trou avec les autres et enfoncez doucement."],["Play warm, not hot","Warm the air with your breath; blow gently and cover holes fully.","Toque com ar quente","Aqueça o ar com a respiração; sopre suavemente e tampe bem os furos.","Jouez avec un air chaud","Réchauffez l'air avec votre souffle; soufflez doucement et bouchez bien les trous."],["Swab and dry","After playing, swab the bore and let the joints dry before storing.","Limpe e seque","Depois de tocar, limpe o interior e deixe as juntas secarem antes de guardar.","Nettoyez et séchez","Après le jeu, nettoyez le tube et laissez sécher les jointures avant de ranger."]],"care":["Support the lower joint with your right thumb so its weight does not pull on the joints.","Apoie a junção inferior com o polegar direito para que o peso não puxe as juntas.","Soutenez la jointure inférieure avec votre pouce droit pour que son poids ne tire pas sur les jointures."]},"tenor-recorder":{"title":["Recorder","Flauta doce","Flûte à bec"],"steps":[["Check the joints","Plastic joints should slide together smoothly — never force them.","Verifique as juntas","As juntas de plástico devem encaixar sem esforço — nunca force.","Vérifiez les jointures","Les jointures en plastique doivent s'assembler facilement — ne forcez jamais."],["Join head to body","Hold each piece close to your hands, line up the holes, and twist gently.","Una a cabeça ao corpo","Segure cada peça perto das mãos, alinhe os furos e gire com cuidado.","Assemblez la tête et le corps","Tenez chaque pièce près de vos mains, alignez les trous et tournez doucement."],["Fit the foot joint","Align its small hole with the others and press it home gently.","Encaixe a junção do pé","Alinhe o pequeno furo com os outros e pressione com cuidado.","Installez le pied","Alignez son petit trou avec les autres et enfoncez doucement."],["Play warm, not hot","Warm the air with your breath; blow gently and cover holes fully.","Toque com ar quente","Aqueça o ar com a respiração; sopre suavemente e tampe bem os furos.","Jouez avec un air chaud","Réchauffez l'air avec votre souffle; soufflez doucement et bouchez bien les trous."],["Swab and dry","After playing, swab the bore and let the joints dry before storing.","Limpe e seque","Depois de tocar, limpe o interior e deixe as juntas secarem antes de guardar.","Nettoyez et séchez","Après le jeu, nettoyez le tube et laissez sécher les jointures avant de ranger."]],"care":["Use a neck strap if you have one; never let the instrument hang by the joints alone.","Use uma alça se tiver; nunca deixe o instrumento pendurado só pelas juntas.","Utilisez une sangle si vous en avez une; ne laissez jamais l'instrument pendre par les seules jointures."]},"bass-recorder":{"title":["Recorder","Flauta doce","Flûte à bec"],"steps":[["Check the joints","Plastic joints should slide together smoothly — never force them.","Verifique as juntas","As juntas de plástico devem encaixar sem esforço — nunca force.","Vérifiez les jointures","Les jointures en plastique doivent s'assembler facilement — ne forcez jamais."],["Join head to body","Hold each piece close to your hands, line up the holes, and twist gently.","Una a cabeça ao corpo","Segure cada peça perto das mãos, alinhe os furos e gire com cuidado.","Assemblez la tête et le corps","Tenez chaque pièce près de vos mains, alignez les trous et tournez doucement."],["Fit the foot joint","Align its small hole with the others and press it home gently.","Encaixe a junção do pé","Alinhe o pequeno furo com os outros e pressione com cuidado.","Installez le pied","Alignez son petit trou avec les autres et enfoncez doucement."],["Play warm, not hot","Warm the air with your breath; blow gently and cover holes fully.","Toque com ar quente","Aqueça o ar com a respiração; sopre suavemente e tampe bem os furos.","Jouez avec un air chaud","Réchauffez l'air avec votre souffle; soufflez doucement et bouchez bien les trous."],["Swab and dry","After playing, swab the bore and let the joints dry before storing.","Limpe e seque","Depois de tocar, limpe o interior e deixe as juntas secarem antes de guardar.","Nettoyez et séchez","Après le jeu, nettoyez le tube et laissez sécher les jointures avant de ranger."]],"care":["Use the neck strap and support the body with your other hand. If your model has a water trap, empty it after playing, then swab each joint.","Use a alça e sustente o corpo com a outra mão. Se o seu modelo tiver reservatório de água, esvazie-o depois de tocar e limpe cada junta.","Utilisez la sangle et soutenez le corps de l'autre main. Si votre modèle a un réservoir d'eau, videz-le après le jeu, puis nettoyez chaque jointure."]},"violin":{"title":["Strings","Cordas","Cordes"],"steps":[["Set up the bow","Tighten the hair until there is a small gap, then rosiness lightly. Never touch the hair with fingers.","Prepare o arco","Aperte as cerdas até ficar um pequeno espaço, depois passe resina levemente. Nunca toque nas cerdas com os dedos.","Préparez l'archet","Sercez les crins jusqu'à laisser un petit espace, puis appliquez légèrement de la colophane. Ne touchez jamais les crins avec les doigts."],["Check the instrument","Bridge standing straight, strings seated in the notches, fine tuners in place.","Verifique o instrumento","Ponte reta, cordas assentadas nos sulcos e afinadores presentes.","Vérifiez l'instrument","Chevalet droit, cordes bien placées dans les encoches et accordeurs en place."],["Tune the strings","Bring each string up slowly with the pegs or fine tuners.","Afine as cordas","Leve cada corda ao tom devagar com as cravetas ou afinadores.","Accordez les cordes","Montez chaque corde jusqu'à la hauteur voulue avec les chevilles ou les accordeurs."],["Play with a light touch","Keep the bow straight and let the string ring; do not press hard.","Toque com leveza","Mantenha o arco reto e deixe a corda vibrar; não pressione com força.","Jouez avec légèreté","Gardez l'archet droit et laissez la corde résonner; n'appuyez pas fort."],["After playing","Wipe strings and body, loosen the bow hair, and put it in the case.","Depois de tocar","Limpe cordas e corpo, afrouxe as cerdas do arco e guarde na capa.","Après le jeu","Essuyez les cordes et le corps, détendez les crins et rangez l'instrument dans son étui."]],"care":["Tune G–D–A–E and give the small body a steady hold under your chin.","Afine G–D–A–E e segure o corpo pequeno com firmeza sob o queixo.","Accordez G–D–A–E et tenez fermement le petit corps sous votre menton."]},"viola":{"title":["Strings","Cordas","Cordes"],"steps":[["Set up the bow","Tighten the hair until there is a small gap, then rosiness lightly. Never touch the hair with fingers.","Prepare o arco","Aperte as cerdas até ficar um pequeno espaço, depois passe resina levemente. Nunca toque nas cerdas com os dedos.","Préparez l'archet","Sercez les crins jusqu'à laisser un petit espace, puis appliquez légèrement de la colophane. Ne touchez jamais les crins avec les doigts."],["Check the instrument","Bridge standing straight, strings seated in the notches, fine tuners in place.","Verifique o instrumento","Ponte reta, cordas assentadas nos sulcos e afinadores presentes.","Vérifiez l'instrument","Chevalet droit, cordes bien placées dans les encoches et accordeurs en place."],["Tune the strings","Bring each string up slowly with the pegs or fine tuners.","Afine as cordas","Leve cada corda ao tom devagar com as cravetas ou afinadores.","Accordez les cordes","Montez chaque corde jusqu'à la hauteur voulue avec les chevilles ou les accordeurs."],["Play with a light touch","Keep the bow straight and let the string ring; do not press hard.","Toque com leveza","Mantenha o arco reto e deixe a corda vibrar; não pressione com força.","Jouez avec légèreté","Gardez l'archet droit et laissez la corde résonner; n'appuyez pas fort."],["After playing","Wipe strings and body, loosen the bow hair, and put it in the case.","Depois de tocar","Limpe cordas e corpo, afrouxe as cerdas do arco e guarde na capa.","Après le jeu","Essuyez les cordes et le corps, détendez les crins et rangez l'instrument dans son étui."]],"care":["Tune C–G–D–A and give the larger body extra support under the chin and shoulder rest.","Afine C–G–D–A e dê mais apoio ao corpo maior com o apoio de queixo e ombro.","Accordez C–G–D–A et soutenez davantage le corps plus grand avec la mentonnière et l'épaule."]},"cello":{"title":["Strings","Cordas","Cordes"],"steps":[["Set up the bow","Tighten the hair until there is a small gap, then rosiness lightly. Never touch the hair with fingers.","Prepare o arco","Aperte as cerdas até ficar um pequeno espaço, depois passe resina levemente. Nunca toque nas cerdas com os dedos.","Préparez l'archet","Sercez les crins jusqu'à laisser un petit espace, puis appliquez légèrement de la colophane. Ne touchez jamais les crins avec les doigts."],["Check the instrument","Bridge standing straight, strings seated in the notches, fine tuners in place.","Verifique o instrumento","Ponte reta, cordas assentadas nos sulcos e afinadores presentes.","Vérifiez l'instrument","Chevalet droit, cordes bien placées dans les encoches et accordeurs en place."],["Tune the strings","Bring each string up slowly with the pegs or fine tuners.","Afine as cordas","Leve cada corda ao tom devagar com as cravetas ou afinadores.","Accordez les cordes","Montez chaque corde jusqu'à la hauteur voulue avec les chevilles ou les accordeurs."],["Play with a light touch","Keep the bow straight and let the string ring; do not press hard.","Toque com leveza","Mantenha o arco reto e deixe a corda vibrar; não pressione com força.","Jouez avec légèreté","Gardez l'archet droit et laissez la corde résonner; n'appuyez pas fort."],["After playing","Wipe strings and body, loosen the bow hair, and put it in the case.","Depois de tocar","Limpe cordas e corpo, afrouxe as cerdas do arco e guarde na capa.","Après le jeu","Essuyez les cordes et le corps, détendez les crins et rangez l'instrument dans son étui."]],"care":["Set the endpin so the neck is at a comfortable height, sit centred with the instrument between your knees, tune C–G–D–A, and retract the endpin before closing the case.","Ajuste o espigão para o braço ficar numa altura confortável, sente-se com o instrumento entre os joelhos, afine C–G–D–A e recolha o espigão antes de fechar a capa.","Réglez la pique pour que le manche soit à une hauteur confortable, asseyez-vous avec l'instrument entre les genoux, accordez C–G–D–A et rentrez la pique avant de fermer l'étui."]},"trumpet":{"title":["Trumpet","Trompete","Trompette"],"steps":[["Insert the mouthpiece","Insert the mouthpiece with a gentle twist, never a knock.","Insira o bocal","Insira o bocal com um giro suave, nunca com um golpe.","Insérez l'embouchure","Insérez l'embouchure d'un geste doux, jamais en cognant."],["Check the slides","Make sure the slides move freely; return them roughly to starting position.","Verifique as válvulas de afinação","Certifique-se de que as válvulas se movem livremente; volte-as mais ou menos à posição inicial.","Vérifiez les coulisses","Vérifiez que les coulisses coulissent librement; remettez-les à peu près à leur position de départ."],["Oil the valves","Press each valve to make sure it moves freely, then oil it lightly.","Oleie as válvulas","Pressione cada válvula para verificar se se move livremente e lubrifique levemente.","Huilez les pistons","Appuyez sur chaque piston pour vérifier qu'il coulisse librement, puis huilez légèrement."],["Empty and swab","Empty the water key and swab the leadpipe after playing.","Esvazie e limpe","Esvazie a chave de água e limpe o tubo depois de tocar.","Videz et nettoyez","Videz le robinet et nettoyez le tube après le jeu."],["Wipe and store","Wipe the instrument and store it in the case.","Limpe e guarde","Limpe o instrumento e guarde-o na capa.","Essuyez et rangez","Essuyez l'instrument et rangez-le dans son étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"flute":{"title":["Flute","Flauta","Flûte"],"steps":[["Join the sections","Join head, body and foot joint, lining up the lip plate and the foot-joint hole before twisting gently.","Una as partes","Una a cabeça, o corpo e a junção do pé, alinhando a platina e o furo do pé antes de girar com cuidado.","Assemblez les parties","Assemblez la tête, le corps et le pied en alignant la plaque et le trou du pied avant de tourner doucement."],["Check the cork","Check the cork position in the head joint if the sound feels weak.","Verifique a rolha","Verifique a posição da rolha na cabeça se o som parecer fraco.","Vérifiez le bouchon","Vérifiez la position du bouchon dans la tête si le son semble faible."],["Relax your fingers","Hold with relaxed fingers so the pads seal without crushing them.","Relaxe os dedos","Segure com os dedos relaxados para que as almofadas vedem sem apertar demais.","Détendez les doigts","Tenez avec les doigts détendus pour que les tampons scellent sans écraser."],["Swab the inside","Swab the inside after playing and let the pads dry.","Limpe o interior","Limpe o interior depois de tocar e deixe as almofadas secarem.","Nettoyez l'intérieur","Nettoyez l'intérieur après le jeu et laissez sécher les tampons."],["Wipe and store","Wipe the instrument and store it in the case.","Limpe e guarde","Limpe o instrumento e guarde-o na capa.","Essuyez et rangez","Essuyez l'instrument et rangez-le dans son étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"clarinet":{"title":["Clarinet","Clarinete","Clarinette"],"steps":[["Fit the reed","Soften the reed in water for a minute, then slide it under the ligature with the tip facing the opening.","Coloque a palheta","Amoleça a palheta na água por um minuto e deslize-a sob a braçadeira com a ponta voltada para a abertura.","Placez l'anche","Ramollissez l'anche dans l'eau une minute, puis glissez-la sous la ligature, la pointe vers l'ouverture."],["Join the sections","Join barrel, upper joint, lower joint and bell, using a little cork grease if needed.","Una as partes","Una o barril, a junta superior, a junta inferior e a campana, usando um pouco de graxa se necessário.","Assemblez les parties","Assemblez le barillet, la jointure supérieure, la jointure inférieure et le pavillon avec un peu de graisse si nécessaire."],["Tighten the ligature","Tighten the ligature only enough to hold the reed.","Aperte a braçadeira","Aperte a braçadeira apenas o suficiente para segurar a palheta.","Serrez la ligature","Serrez la ligature juste assez pour maintenir l'anche."],["Swab the bore","Swab the bore after playing and dry the reed on a flat surface.","Limpe o tubo","Limpe o tubo depois de tocar e seque a palheta numa superfície plana.","Nettoyez le tube","Nettoyez le tube après le jeu et séchez l'anche sur une surface plane."],["Store reeds flat","Store reeds flat in a reed case.","Guarde as palhetas","Guarde as palhetas num estojo próprio, deitadas.","Rangez les anches","Rangez les anches à plat dans leur boîtier."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"alto-saxophone":{"title":["Alto Saxophone","Saxofone Alto","Saxophone Alto"],"steps":[["Attach the neck","Attach the neck and tighten the screw gently.","Prenda o pescoço","Prenda o pescoço e aperte o parafuso com cuidado.","Fixez le col","Fixez le col et serrez doucement la vis."],["Fit the reed","Fit the reed under the ligature, tip aligned with the mouthpiece tip.","Coloque a palheta","Coloque a palheta sob a braçadeira, com a ponta alinhada à ponta do bocal.","Placez l'anche","Placez l'anche sous la ligature, la pointe alignée avec celle de l'embouchure."],["Use the neck strap","Use the neck strap so the instrument rests on your body, not your hands.","Use a alça","Use a alça para que o instrumento descanse no corpo, não nas mãos.","Utilisez la sangle","Utilisez la sangle pour que l'instrument repose sur votre corps, pas sur vos mains."],["Join the sections","Join the body, bow and bell with a gentle twist.","Una as partes","Una o corpo, a curva e a campana com um giro suave.","Assemblez les parties","Assemblez le corps, la courbure et le pavillon d'un geste doux."],["Swab the body","Swab the body and dry the reed after playing.","Limpe o corpo","Limpe o corpo e seque a palheta depois de tocar.","Nettoyez le corps","Nettoyez le corps et séchez l'anche après le jeu."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"oboe":{"title":["Oboe","Oboé","Hautbois"],"steps":[["Soak the reed","Soak the reed until it is ready; handle it by the cork, not the tip.","Umedeça a palheta","Umedeça a palheta até ficar pronta; segure-a pela rolha, não pela ponta.","Faites tremper l'anche","Faites tremper l'anche jusqu'à ce qu'elle soit prête; tenez-la par le liège, pas par la pointe."],["Join the joints","Join the top joint, lower joint and bell carefully — the tenons are delicate.","Una as juntas","Una a junta superior, a junta inferior e a campana com cuidado — os encaixes são delicados.","Assemblez les jointures","Assemblez la jointure supérieure, la jointure inférieure et le pavillon avec soin — les tenons sont fragiles."],["Use a supported rest","Use a supported thumb rest and keep fingers relaxed over the holes.","Use apoio","Use um apoio para o polegar e mantenha os dedos relaxados sobre os furos.","Utilisez un support","Utilisez un support de pouce et gardez les doigts détendus sur les trous."],["Swab each joint","Swab each joint after playing.","Limpe cada junta","Limpe cada junta depois de tocar.","Nettoyez chaque jointure","Nettoyez chaque jointure après le jeu."],["Store the reed","Store the reed in its case and the instrument in its case.","Guarde a palheta","Guarde a palheta no estojo e o instrumento na capa.","Rangez l'anche","Rangez l'anche dans son boîtier et l'instrument dans son étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"bassoon":{"title":["Bassoon","Fagote","Basson"],"steps":[["Get support","Sit or stand with support — use the seat strap or floor peg.","Garanta apoio","Sente-se ou fique em pé com apoio — use a alça ou o espigão.","Installez un support","Asseyez-vous ou tenez-vous avec un support — utilisez la sangle ou la pique."],["Fit the reed","Fit the reed on the bocal with a gentle twist.","Coloque a palheta","Coloque a palheta no bocal com um giro suave.","Placez l'anche","Placez l'anche sur le bec d'un geste doux."],["Join the sections","Join wing joint, boot, long joint and bell, lining up the keys before pressing together.","Una as partes","Una a junta da asa, a bota, a junta longa e a campana, alinhando as chaves antes de apertar.","Assemblez les parties","Assemblez la jointure d'aile, la botte, la jointure longue et le pavillon en alignant les clés avant de presser."],["Swab the joints","Swab the joints after playing.","Limpe as juntas","Limpe as juntas depois de tocar.","Nettoyez les jointures","Nettoyez les jointures après le jeu."],["Dry the reed","Dry the reed and store it flat.","Seque a palheta","Seque a palheta e guarde-a deitada.","Séchez l'anche","Séchez l'anche et rangez-la à plat."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"trombone":{"title":["Trombone","Trombone","Trombone"],"steps":[["Put the slide together","Put the slide together and hold it at its balance point so it cannot drop.","Monte a vara","Monte a vara e segure-a no ponto de equilíbrio para que não caia.","Assemblez la coulisse","Assemblez la coulisse et tenez-la à son point d'équilibre pour éviter qu'elle tombe."],["Check the water key","Check the water key and empty it when needed.","Verifique a chave de água","Verifique a chave de água e esvazie-a quando necessário.","Vérifiez le robinet","Vérifiez le robinet et videz-le si nécessaire."],["Care for the slide","Apply slide cream/oil and move the slide gently to spread it.","Cuide da vara","Aplique creme/óleo para vara e mova-a suavemente para espalhar.","Entretenez la coulisse","Appliquez de la crème/huile et déplacez doucement la coulisse pour la répartir."],["Swab the mouthpiece","Swab the mouthpiece and leadpipe after playing.","Limpe o bocal","Limpe o bocal e o tubo depois de tocar.","Nettoyez l'embouchure","Nettoyez l'embouchure et le tube après le jeu."],["Store with care","Store upright or flat in the case; never rest it on the slide alone.","Guarde com cuidado","Guarde em pé ou deitado na capa; nunca apoie-o apenas na vara.","Rangez avec soin","Rangez debout ou à plat dans l'étui; ne le posez jamais uniquement sur la coulisse."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"french-horn":{"title":["French Horn","Trompa","Cor d'harmonie"],"steps":[["Insert the mouthpiece","Insert the mouthpiece with a gentle twist, never a knock.","Insira o bocal","Insira o bocal com um giro suave, nunca com um golpe.","Insérez l'embouchure","Insérez l'embouchure d'un geste doux, jamais en cognant."],["Check the leadpipe","Check the leadpipe and water key; empty any water.","Verifique o tubo","Verifique o tubo e a chave de água; esvazie qualquer água.","Vérifiez le tube","Vérifiez le tube et le robinet; videz l'eau éventuelle."],["Check the rotors","Press each rotor to be sure it springs back; oil sparingly if sticky.","Verifique os pistões rotativos","Pressione cada pistão para garantir que volta; lubrifique pouco se estiver pesado.","Vérifiez les pistons rotatifs","Appuyez sur chaque piston pour vérifier qu'il revient; huilez légèrement si besoin."],["Place your hand","Place your hand correctly in the bell for a centred sound.","Coloque a mão","Coloque a mão corretamente na campana para um som centralizado.","Placez la main","Placez correctement la main dans le pavillon pour un son centré."],["Wipe and swab","Wipe and swab after playing, then store in the case.","Limpe e guarde","Limpe e enxugue depois de tocar, depois guarde na capa.","Essuyez et rangez","Essuyez et nettoyez après le jeu, puis rangez dans l'étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"euphonium":{"title":["Euphonium","Eufônio","Euphonium"],"steps":[["Insert the mouthpiece","Insert the mouthpiece with a gentle twist.","Insira o bocal","Insira o bocal com um giro suave.","Insérez l'embouchure","Insérez l'embouchure d'un geste doux."],["Oil the valves","Oil the valves and check each one springs back.","Oleie as válvulas","Oleie as válvulas e verifique se cada uma volta ao lugar.","Huilez les pistons","Huilez les pistons et vérifiez que chacun revient."],["Check the slides","Make sure the slides move freely; return them roughly to starting position.","Verifique as válvulas de afinação","Certifique-se de que as válvulas se movem livremente; volte-as mais ou menos à posição inicial.","Vérifiez les coulisses","Vérifiez que les coulisses coulissent librement; remettez-les à peu près à leur position de départ."],["Empty and swab","Empty the water keys and swab the leadpipe.","Esvazie e limpe","Esvazie as chaves de água e limpe o tubo.","Videz et nettoyez","Videz les robinets et nettoyez le tube."],["Wipe and store","Wipe the instrument and store it in the case.","Limpe e guarde","Limpe o instrumento e guarde-o na capa.","Essuyez et rangez","Essuyez l'instrument et rangez-le dans son étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"tuba":{"title":["Tuba","Tuba","Tuba"],"steps":[["Use a stand","Set the instrument on a stand or your lap — never let it rest on its valves.","Use um suporte","Coloque o instrumento num suporte ou no colo — nunca descanse sobre as válvulas.","Utilisez un support","Posez l'instrument sur un support ou sur vos genoux — jamais sur les pistons."],["Insert the mouthpiece","Insert the mouthpiece gently and check the leadpipe.","Insira o bocal","Insira o bocal com cuidado e verifique o tubo.","Insérez l'embouchure","Insérez l'embouchure doucement et vérifiez le tube."],["Oil the valves","Oil the valves and move the slides freely.","Oleie as válvulas","Oleie as válvulas e mova as válvulas de afinação livremente.","Huilez les pistons","Huilez les pistons et déplacez librement les coulisses."],["Empty the water keys","Empty the water keys after playing; a tuba collects a lot of water.","Esvazie a água","Esvazie as chaves de água depois de tocar; a tuba acumula muita água.","Videz les robinets","Videz les robinets après le jeu; une tuba accumule beaucoup d'eau."],["Lift, don't drag","Lift, don't drag, and store in the case.","Levante, não arraste","Levante, não arraste, e guarde na capa.","Soulevez, ne traînez pas","Soulevez, ne traînez pas, et rangez dans l'étui."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"glockenspiel":{"title":["Glockenspiel","Glockenspiel","Glockenspiel"],"steps":[["Set the height","Set it on its stand at about belly-button height.","Ajuste a altura","Coloque-o no suporte mais ou menos na altura do umbigo.","Réglez la hauteur","Placez-le sur son support à peu près à hauteur du nombril."],["Use soft mallets","Use yarn or rubber mallets — hard sticks can damage the bars.","Use baquetas macias","Use baquetas de lã ou borracha — bastões duros podem danificar as barras.","Utilisez des maillets souples","Utilisez des maillets en laine ou en caoutchouc — les baguettes dures peuvent abîmer les lames."],["Strike the centre","Strike the centre of the bar and let it ring; do not hold the mallet on the bar.","Bata no centro","Bata no centro da barra e deixe soar; não segure a baqueta sobre a barra.","Frappez le centre","Frappez le centre de la lame et laissez résonner; ne maintenez pas le maillet sur la lame."],["Wipe the bars","Wipe the bars with a soft dry cloth.","Limpe as barras","Limpe as barras com um pano macio e seco.","Essuyez les lames","Essuyez les lames avec un chiffon doux et sec."],["Cover or case it","Cover or case it when finished.","Cubra ou guarde","Cubra ou guarde na capa quando terminar.","Couvrez ou rangez","Couvrez ou rangez dans son étui lorsque vous avez terminé."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]},"snare-drum":{"title":["Snare Drum","Caixa","Caisse claire"],"steps":[["Set the height","Set it on its stand at about belly-button height and tighten the legs so it cannot wobble.","Ajuste a altura","Coloque-a no suporte mais ou menos na altura do umbigo e aperte as pernas para não balançar.","Réglez la hauteur","Placez-la sur son support à peu près à hauteur du nombril et serrez les pieds pour éviter qu'elle bouge."],["Check the heads","Check the heads — they should be firm but not drum-tight; even tension all round.","Verifique as peles","Verifique as peles — devem estar firmes, mas não demasiado tensas; tensão uniforme.","Vérifiez les peaux","Vérifiez les peaux — fermes mais pas trop tendues; tension uniforme."],["Check the snare wires","Check the snare wires are seated and the throw-off is engaged.","Verifique as cordas","Verifique se as cordas da caixa estão assentadas e o mecanismo está engatado.","Vérifiez les timbres","Vérifiez que les timbres sont bien en place et que le mécanisme est engagé."],["Play with relaxed sticks","Play with relaxed sticks near the middle of the head.","Toque com baquetas relaxadas","Toque com as baquetas relaxadas perto do centro da pele.","Jouez avec des baguettes détendues","Jouez avec des baguettes détendues près du centre de la peau."],["Wipe and loosen","Wipe the hoop and heads, then loosen the stand before storing.","Limpe e afrouxe","Limpe o aro e as peles, depois afrouxe o suporte antes de guardar.","Essuyez et desserrez","Essuyez le cerceau et les peaux, puis desserrez le support avant de ranger."]],"care":["No external links for now — keep care instructions on the device.","Sem links externos por agora — mantenha as instruções no dispositivo.","Pas de liens externes pour l'instant — gardez les instructions sur l'appareil."]}};
  function readyLang() { return (typeof window.getLang === 'function') ? window.getLang() : 'en'; }
  function readyText(triple) { if (!triple) return ''; var lang = readyLang(); return triple[lang === 'pt' ? 1 : lang === 'fr' ? 2 : 0] || triple[0] || ''; }
  function readyStepTitle(step) { return [step[0], step[2], step[4]]; }
  function readyStepText(step) { return [step[1], step[3], step[5]]; }
  function readyChapter(id) { return READY_CHAPTERS[id] || READY_CHAPTERS['ukulele']; }

  // ── CHORD CHANGE DRILLS ────────────────────────────────────────────────
  var DRILL_UI = {
    title: ['Chord changes', 'Trocas de acordes', 'Changements d’accords'],
    intro: ['Changing chords is what turns practice into a song. Each drill counts you in, holds each chord for four beats, then gives you time to move. Slow the tempo whenever you need it.',
            'Trocar acordes é o que transforma o estudo em música. Cada exercício conta o tempo, mantém cada acorde por quatro batidas e depois dá tempo para mudar. Diminua o andamento quando precisar.',
            'Changer d’accord, c’est ce qui transforme l’exercice en chanson. Chaque exercice vous compte, maintient chaque accord quatre temps, puis vous laisse le temps de bouger. Ralentissez quand vous voulez.'],
    round1: ['4 beats to move', '4 tempos para mudar', '4 temps pour changer'],
    round2: ['2 beats to move', '2 tempos para mudar', '2 temps pour changer'],
    round3: ['No pause', 'Sem pausa', 'Sans pause'],
    countIn: ['Count-in', 'Contagem', 'Décompte'],
    clean: ['I played it cleanly', 'Toquei sem erros', 'J’ai joué sans faute'],
    needRun: ['Play a full loop first', 'Toque um ciclo completo primeiro', 'Jouez d’abord un cycle complet'],
    slower: ['Slower', 'Mais lento', 'Plus lent'],
    faster: ['Faster', 'Mais rápido', 'Plus rapide'],
    start: ['Start', 'Começar', 'Démarrer'],
    stop: ['Stop', 'Parar', 'Arrêter'],
    done: ['Done', 'Concluído', 'Terminé'],
    switchLabel: ['Move', 'Mudar', 'Bouger'],
    micOn: ['Microphone on', 'Microfone ligado', 'Micro activé'],
    micOff: ['Microphone off', 'Microfone desligado', 'Micro désactivé'],
    fbMatch: ['Nice — that\'s {chord}.', 'Muito bem — é {chord}.', 'Bien joué — c’est {chord}.'],
    fbAlmost: ['Close. Make sure every string rings, then try again.', 'Quase. Confira se todas as cordas soam e tente de novo.', 'Presque. Vérifiez que toutes les cordes sonnent, puis réessayez.'],
    fbWrong: ['That sounded like {heard}. This drill needs {chord}.', 'Soou como {heard}. Este exercício pede {chord}.', 'On dirait {heard}. Cet exercice demande {chord}.'],
    fbNothing: ['I didn\'t hear a chord. Check the microphone and strum again.', 'Não ouvi um acorde. Verifique o microfone e bata de novo.', 'Je n’ai pas entendu d’accord. Vérifiez le micro et grattez à nouveau.'],
    fbNoMic: ['The microphone is off, so this run won\'t earn XP. You can still mark it done.', 'O microfone está desligado, então esta rodada não ganha XP. Você ainda pode marcar como concluído.', 'Le micro est désactivé, donc cette série ne rapporte pas d’XP. Vous pouvez toujours la marquer comme terminée.'],
    fbVerified: ['Every chord rang out clearly. +10 XP', 'Todos os acordes soaram com clareza. +10 XP', 'Tous les accords ont bien sonné. +10 XP']
  };
  var DRILLS = [
    { id: 'c-am', title: ['C ↔ Am', 'C ↔ Am', 'C ↔ Am'], desc: ['Two shapes that share a finger position. Keep your place on the G string as you swap.', 'Dois acordes que compartilham uma posição. Mantenha o dedo na corda G ao trocar.', 'Deux formes qui partagent une position. Gardez votre doigt sur la corde G en changeant.'], chords: ['C', 'Am'], core: true },
    { id: 'c-f', title: ['C ↔ F', 'C ↔ F', 'C ↔ F'], desc: ['Your middle finger stays put; add your index finger for F.', 'O dedo médio fica parado; acrescente o indicador para F.', 'Votre majeur reste en place ; ajoutez l’index pour F.'], chords: ['C', 'F'], core: true },
    { id: 'c-g7', title: ['C ↔ G7', 'C ↔ G7', 'C ↔ G7'], desc: ['One finger becomes three. Keep the open G string clear.', 'Um dedo vira três. Deixe a corda G solta soar.', 'Un doigt devient trois. Laissez la corde G à vide résonner.'], chords: ['C', 'G7'], core: true },
    { id: 'c-g', title: ['C ↔ G', 'C ↔ G', 'C ↔ G'], desc: ['Swap the single finger for the three-finger G shape.', 'Troque o acorde de um dedo pela forma de três dedos de G.', 'Remplacez l’accord à un doigt par la forme G à trois doigts.'], chords: ['C', 'G'], core: true },
    { id: 'c-am-f-g', title: ['C – Am – F – G', 'C – Am – F – G', 'C – Am – F – G'], desc: ['The four-chord loop. Lift early so your strumming hand never stops.', 'O ciclo de quatro acordes. Levante o dedo antes para a mão da batida nunca parar.', 'La boucle de quatre accords. Levez tôt pour que la main ne s’arrête jamais.'], chords: ['C', 'Am', 'F', 'G'], core: false },
    { id: 'c-g-am-f', title: ['C – G – Am – F', 'C – G – Am – F', 'C – G – Am – F'], desc: ['The same four chords in a different order. Keep the beat even.', 'Os mesmos quatro acordes em outra ordem. Mantenha o tempo constante.', 'Les mêmes quatre accords dans un autre ordre. Gardez un tempo régulier.'], chords: ['C', 'G', 'Am', 'F'], core: false }
  ];
  var DRILL_START_BPM = 72;
  function drillById(id) {
    for (var i = 0; i < DRILLS.length; i++) if (DRILLS[i].id === id) return DRILLS[i];
    return DRILLS[0];
  }
  function drillSequence(drill, stage) {
    var switchBeats = stage === 0 ? 4 : stage === 1 ? 2 : 0;
    var seq = [];
    for (var round = 0; round < 2; round++) {
      for (var i = 0; i < drill.chords.length; i++) {
        seq.push({ chord: drill.chords[i], beats: 4 });
        if (switchBeats) seq.push({ chord: null, beats: switchBeats });
      }
    }
    return seq;
  }

  // ── MAP ────────────────────────────────────────────────────────────────
  function renderMap() {
    var next = Progress.getNextLesson();
    var completed = Progress.getCompletedCount();
    var total = flatLessons().length;
    var pct = total ? Math.round(completed / total * 100) : 0;
    var started = completed > 0;

    var html = '<div class="screen map-screen">';
    html += '<header class="app-header">';
    html += '<div class="brand"><img class="brand-logo" src="' + logoSrc() + '" alt="Preludio Ukulele"><div class="brand-sub">gCEA · C6 tuning</div></div>';
    html += '<div class="header-actions">';
    html += '<button class="icon-btn labeled" data-action="open-practice" aria-label="' + esc(t('Practice')) + '">🎯<span class="icon-label">' + t('Practice') + '</span></button>';
    html += '<button class="icon-btn labeled" data-action="open-first-sound" aria-label="' + esc(t('First sounds')) + '">♪<span class="icon-label">' + t('First sounds') + '</span></button>';
    html += '<button class="icon-btn labeled" data-action="open-settings" aria-label="' + esc(t('Settings')) + '">⚙<span class="icon-label">' + t('Settings') + '</span></button>';
    html += '</div></header>';
    var _name = getStudentName();
    if (_name) html += renderStudentCard(_name);

    html += '<div class="course-progress"><div class="course-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="' + t('Completed') + '"><div class="course-progress-fill" style="width:' + pct + '%"></div></div><div class="course-progress-label">' + completed + ' / ' + total + '</div></div>';

    if (next) {
      html += '<section class="continue-card">';
      html += '<div class="continue-copy">';
      html += '<div class="continue-kicker">' + t(started ? 'Continue where you left off' : 'Start here') + '</div>';
      html += '<div class="continue-title">' + esc(lessonTitle(next)) + '</div>';
      html += '<div class="continue-sub">' + esc(t(next.unitTitle)) + ' · ' + (next.index + 1) + ' / ' + total + '</div>';
      html += '</div>';
      html += '<button class="btn primary" data-action="open-lesson" data-id="' + next.id + '">' + t('Start') + '</button>';
      html += '</section>';
    } else {
      html += '<section class="continue-card done">';
      html += '<div class="continue-copy"><div class="continue-kicker">' + t('Completed') + '</div>';
      html += '<div class="continue-title">' + t('All lessons complete') + '</div>';
      html += '<div class="continue-sub">' + t('Replay any lesson to keep your skills sharp.') + '</div></div>';
      html += '</section>';
    }

    html += '<a class="support-card" href="https://ko-fi.com/preludio" target="_blank" rel="noopener noreferrer">'
      + '<span class="support-card-icon" aria-hidden="true">☕</span>'
      + '<span class="support-card-copy"><strong>' + t('Support Preludio (optional)') + '</strong>'
      + '<small>' + t('Free to use. Tips are voluntary and grant no extra rights.') + '</small></span>'
      + '<span class="support-card-arrow" aria-hidden="true">›</span></a>';

    html += '<div class="stats-row">';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getLevel() + '</div><div class="stat-label">' + t('Level') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getXp() + '</div><div class="stat-label">' + t('XP') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getStreak() + '</div><div class="stat-label">' + t('Day streak') + '</div></div>';
    html += '</div>';

    html += '<button class="report-open" data-action="open-report">📋 ' + t('Progress report') + '</button>';
    html += '<button class="report-open" data-action="open-song-library">♫ ' + t('Try a song') + '</button>';
    html += '<button class="tour-link" data-action="open-tour">' + t('How this app works') + '</button>';
    


    html += '<button class="ready-card' + (Progress.hasSeenReady() ? ' done' : '') + '" data-action="open-ready">';
    html += '<span class="ready-icon" aria-hidden="true">' + (Progress.hasSeenReady() ? '✓' : '🧰') + '</span>';
    html += '<span class="ready-copy"><strong>' + esc(t('Get your instrument ready')) + '</strong><small>' + esc(t('Assembly and simple care, before your first sound.')) + '</small></span>';
    html += '<span class="ready-status">' + esc(Progress.hasSeenReady() ? t('Done') : t('Get ready')) + '</span><span class="cta-arrow">›</span>';
    html += '</button>';

    if (!Progress.hasSeenFirstSound()) {
      html += '<button class="first-sound-cta" data-action="open-first-sound">';
      html += '<span class="cta-icon" aria-hidden="true">♪</span>';
      html += '<span class="cta-copy"><strong>' + t('New here? Make your first sound') + '</strong><small>' + t('A quick guide before note one.') + '</small></span>';
      html += '<span class="cta-arrow">›</span>';
      html += '</button>';
    }

    if (Progress.getLearnedCount('note') >= 2 || Progress.getLearnedCount('chord') >= 2) {
      html += '<button class="practice-banner" data-action="open-hub">';
      html += '<span class="cta-icon" aria-hidden="true">🎯</span>';
      html += '<span class="cta-copy"><strong>' + t('Ready for a challenge?') + '</strong><small>' + t('Timed games and tools to keep you sharp.') + '</small></span>';
      html += '<span class="cta-arrow">›</span>';
      html += '</button>';
    }

    html += renderDigestCard();
    html += renderPlanCard();

    CURRICULUM.units.forEach(function (unit) {
      var done = unit.lessons.filter(function (l) { return Progress.isCompleted(l.id); }).length;
      var unitPct = Math.round(done / unit.lessons.length * 100);
      html += '<section class="unit">';
      html += '<div class="unit-head"><h2>' + esc(t(unit.title)) + '</h2><span class="unit-count">' + done + '/' + unit.lessons.length + '</span></div>';
      html += '<p class="unit-sub">' + esc(t(unit.subtitle)) + '</p>';
      html += '<div class="unit-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + unitPct + '" aria-label="' + esc(t(unit.title)) + '"><div class="unit-bar-fill" style="width:' + unitPct + '%"></div></div>';
      html += '<div class="lesson-list">';
      unit.lessons.forEach(function (lesson) {
        var unlocked = Progress.isUnlocked(lesson.id);
        var completedLesson = Progress.isCompleted(lesson.id);
        var stars = Progress.getStars(lesson.id);
        var cls = 'lesson-node' + (unlocked ? '' : ' locked') + (completedLesson ? ' completed' : '');
        html += '<div class="' + cls + '">';
        html += '<button class="node-main" data-action="open-lesson" data-id="' + lesson.id + '"' + (unlocked ? '' : ' disabled') + '>';
        html += '<span class="lesson-icon ' + lessonIconClass(lesson) + '">' + esc(lessonIcon(lesson)) + '</span>';
        html += '<span class="node-copy"><span class="node-title">' + esc(lessonTitle(lesson)) + '</span><span class="node-desc">' + esc(t(lesson.description)) + '</span></span>';
        html += '<span class="node-status">' + (unlocked ? (completedLesson ? starsHtml(stars) : '<span class="node-go">›</span>') : lockSvg()) + '</span>';
        html += '</button>';
        if (unlocked && lesson.type !== 'parts') html += '<button class="node-reference" data-action="open-reference" data-id="' + lesson.id + '" aria-label="' + esc(t('View reference')) + '">👁</button>';
        html += '</div>';
      });
      html += '</div></section>';
    });

    html += '<footer class="app-footer">Preludio Ukulele · v0.11 · © 2026 Eduardo de Farias Machado. All rights reserved. <a href="LICENSE">Licence</a> · <a href="THIRD_PARTY_NOTICES.md">Third-party notices</a> '
      + t("Free to use. Tips are voluntary and grant no extra rights.")
      + ' · <a href="https://ko-fi.com/preludio" target="_blank" rel="noopener noreferrer">'
      + t("Support Preludio (optional)") + '</a></footer>';
    html += '</div>';
    return html;
  }

  // ── SONG LIBRARY ────────────────────────────────────────────────────
  function renderSongLibrary() {
    var songs = flatLessons().filter(function (l) { return l.type === 'song'; });
    var html = '<div class="screen song-lib-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="back-map" aria-label="' + esc(t('Back')) + '">←</button>';
    html += '<div class="header-title">' + t('Song Library') + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body report-body">';
    html += '<div class="kicker">' + t('Songs') + '</div>';
    html += '<h1 class="lesson-title">' + t('Song Library') + '</h1>';
    html += '<p class="lesson-desc">' + t('Pick any song you can play. Songs unlock as you learn new chords and notes.') + '</p>';
    if (!songs.length) {
      html += '<p class="report-empty">' + t('No songs yet.') + '</p>';
    } else {
      html += '<div class="song-lib-list">';
      songs.forEach(function (song) {
        var unlocked = Progress.isUnlocked(song.id);
        var done = Progress.isCompleted(song.id);
        var cls = 'song-lib-card' + (unlocked ? '' : ' locked') + (done ? ' done' : '');
        html += '<div class="' + cls + '">';
        html += '<div class="song-lib-head"><span class="song-lib-title">♫ ' + esc(lessonTitle(song)) + '</span>';
        html += done ? starsHtml(Progress.getStars(song.id)) : '';
        html += '</div>';
        html += '<div class="song-lib-level">' + esc(t(song.unitTitle)) + '</div>';
        html += '<p class="song-lib-notes">' + esc(t(song.description)) + '</p>';
        html += '<div class="song-lib-actions">';
        html += unlocked
          ? '<button class="btn secondary btn-small" data-action="open-lesson" data-id="' + song.id + '">' + t('Play') + '</button>'
          : '<span class="song-lib-lock">🔒 ' + t('Locked') + '</span>';
        html += '</div></div>';
      });
      html += '</div>';
    }
    html += '</div></div>';
    return html;
  }

  // ── WEEKLY DIGEST ───────────────────────────────────────────────────
  var DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var GOAL_OPTIONS = [30, 60, 120, 180];

  function dateKeyFor(date) {
    return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) + '-' + ('0' + date.getDate()).slice(-2);
  }
  function weekStart() {
    var d = new Date();
    var day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function weekDays() {
    var start = weekStart();
    var activity = Progress.getActivity();
    return DAY_KEYS.map(function (label, i) {
      var d = new Date(start);
      d.setDate(start.getDate() + i);
      var key = dateKeyFor(d);
      return { label: label, key: key, minutes: Math.round((activity[key] || 0) / 60) };
    });
  }
  function digestData() {
    var days = weekDays();
    var total = days.reduce(function (sum, d) { return sum + d.minutes; }, 0);
    var active = days.filter(function (d) { return d.minutes > 0; }).length;
    var best = days.reduce(function (a, b) { return b.minutes > a.minutes ? b : a; }, days[0]);
    var key = dateKeyFor(weekStart());
    var dates = Progress.getBadgeDates();
    var badges = Object.keys(dates).filter(function (id) { return dates[id] >= key && BADGE_LABELS[id]; });
    var headline = active >= 5 ? 'A wonderful week of music.'
      : active >= 3 ? 'You kept the music going.'
        : active > 0 ? 'Every bit of practice counts.' : 'Start with one note today.';
    return { key: key, days: days, total: total, active: active, best: best, goal: Progress.getWeeklyGoal(), badges: badges, headline: headline };
  }
  function renderDigestCard() {
    var d = digestData();
    if (!d.total || Progress.getDigestSeen() === d.key) return '';
    var bars = d.days.map(function (day) {
      var h = Math.min(24, Math.max(3, day.minutes));
      return '<span class="digest-col"><span class="digest-bar' + (day.key === todayKey() ? ' digest-bar-today' : '') + '" style="height:' + h + 'px"></span></span>';
    }).join('');
    return '<section class="digest-card">' +
      '<div class="digest-card-head"><div><div class="digest-card-kicker">' + t('This week in music') + '</div>' +
      '<div class="digest-card-title">' + esc(t(d.headline)) + '</div></div>' +
      '<button class="digest-dismiss" data-action="dismiss-digest" aria-label="' + esc(t('Close')) + '">✕</button></div>' +
      '<div class="digest-card-min">' + d.total + ' ' + t('Minutes') + ' · ' + d.active + ' ' + t('Active days') + '</div>' +
      '<div class="digest-bars">' + bars + '</div>' +
      '<button class="btn secondary btn-small" data-action="open-digest">' + t('Weekly digest') + '</button>' +
      '</section>';
  }

  function digestText(d) {
    return [
      'Preludio Ukulele — ' + t('Weekly digest'),
      t(d.headline),
      t('Minutes') + ': ' + d.total,
      t('Active days') + ': ' + d.active,
      t('Day streak') + ': ' + Progress.getStreak(),
      t('Weekly goal') + ': ' + d.goal
    ].join('\n');
  }

  function renderDigest() {
    var d = digestData();
    var pct = Math.min(100, Math.round(d.total / d.goal * 100));
    var goalText = d.total >= d.goal
      ? t('✓ Goal met — {total} of {goal} min!').replace('{total}', d.total).replace('{goal}', d.goal)
      : t('{remaining} min to reach your {goal}-minute goal').replace('{remaining}', d.goal - d.total).replace('{goal}', d.goal);
    var bars = d.days.map(function (day) {
      var h = Math.min(60, Math.max(4, Math.round(day.minutes / 3)));
      return '<div class="digest-col' + (day.key === todayKey() ? ' digest-col-today' : '') + '">' +
        '<span class="digest-bar' + (day.key === todayKey() ? ' digest-bar-today' : '') + '" style="height:' + h + 'px"></span>' +
        '<span class="digest-col-label">' + t(day.label) + '</span>' +
        '<span class="digest-col-min">' + day.minutes + '</span></div>';
    }).join('');
    var goalChips = GOAL_OPTIONS.map(function (min) {
      return '<button class="digest-goal-chip' + (min === d.goal ? ' active' : '') + '" data-action="digest-goal" data-min="' + min + '">' + min + '</button>';
    }).join('');
    var badgeHtml = d.badges.length
      ? d.badges.map(function (id) { return '<span class="digest-badge">' + BADGE_INFO[id] + ' ' + esc(t(BADGE_LABELS[id])) + '</span>'; }).join('')
      : '<span class="report-empty">' + t('No new badges this week') + '</span>';

    var html = '<div class="screen digest-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="close-digest" aria-label="' + esc(t('Back')) + '">←</button>';
    html += '<div class="header-title">' + t('Weekly digest') + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body report-body">';
    html += '<div class="kicker">' + t('This week in music') + '</div>';
    html += '<h1 class="lesson-title">' + esc(t(d.headline)) + '</h1>';
    html += '<div class="digest-stats-row">';
    html += '<div class="stat-card"><div class="stat-value">' + d.total + '</div><div class="stat-label">' + t('Minutes') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + d.active + '</div><div class="stat-label">' + t('Active days') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getStreak() + '</div><div class="stat-label">' + t('Day streak') + '</div></div>';
    html += '</div>';
    html += '<div class="report-section-label">' + t('Daily practice (minutes)') + '</div>';
    html += '<div class="digest-bars-tall">' + bars + '</div>';
    html += '<p class="digest-best">' + t('Best day: {label} · {minutes} min').replace('{label}', t(d.best.label)).replace('{minutes}', d.best.minutes) + '</p>';
    html += '<div class="report-section-label">' + t('Weekly goal') + '</div>';
    html += '<div class="digest-goal"><div class="digest-goal-track"><div class="digest-goal-fill" style="width:' + pct + '%"></div></div>';
    html += '<div class="digest-goal-status">' + esc(goalText) + '</div>';
    html += '<div class="digest-goal-options">' + goalChips + '</div></div>';
    html += '<div class="report-section-label">' + t('New badges this week') + '</div>';
    html += '<div class="report-badges">' + badgeHtml + '</div>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn secondary" data-action="copy-digest">' + t('Copy recap') + '</button>';
    html += '<button class="btn secondary" data-action="print-digest">' + t('Print') + '</button></div>';
    return html + '</div>';
  }

  // ── TOUR / REFERENCE ────────────────────────────────────────────────
  var TOUR_SLIDES = [
    { title: 'Welcome to Preludio Ukulele', text: 'A one-minute tour to show you how everything fits together.', art: '♪' },
    { title: 'Follow your lesson path', text: 'Start at the top. Each lesson unlocks the next one, so you always know what to practice.', art: '🗺️' },
    { title: 'See it, then check it', text: 'Every note and chord has a clear picture on the fretboard, followed by a quick check.', art: 'fret' },
    { title: 'Play it yourself', text: 'Hear the model, then play it on your own ukulele. Tap “I played it” when you are ready.', art: '🎶' },
    { title: 'Practice and tools', text: 'Timed games, a metronome, a tuner, and a chord chart are one tap away.', art: '🎯' },
    { title: 'Watch yourself grow', text: 'Stars, XP, and your progress report show how far you have come.', art: '📋' }
  ];

  function renderTour() {
    var slide = TOUR_SLIDES[APP.tourSlide] || TOUR_SLIDES[0];
    var art = slide.art === 'fret' ? Graphics.fretboard(4, 1, t('E')) : '<span>' + esc(slide.art) + '</span>';
    var dots = TOUR_SLIDES.map(function (_, i) {
      return '<span class="tour-dot' + (i === APP.tourSlide ? ' active' : '') + '"></span>';
    }).join('');
    var html = '<div class="screen tour-screen">';
    html += '<header class="lesson-header"><button class="icon-btn" data-action="tour-finish" aria-label="' + esc(t('Close')) + '">✕</button>';
    html += '<div class="lesson-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round((APP.tourSlide + 1) / TOUR_SLIDES.length * 100) + '"><div class="lesson-progress-fill" style="width:' + Math.round((APP.tourSlide + 1) / TOUR_SLIDES.length * 100) + '%"></div></div></header>';
    html += '<div class="lesson-body tour-body"><div class="kicker">' + t('Quick tour') + '</div>';
    html += '<h1 class="lesson-title">' + esc(t(slide.title)) + '</h1>';
    html += '<p class="lesson-desc">' + esc(t(slide.text)) + '</p>';
    html += '<div class="tour-art">' + art + '</div>';
    html += '<div class="tour-dots">' + dots + '</div></div>';
    html += '<div class="action-bar">';
    html += '<button class="btn secondary" data-action="tour-back"' + (APP.tourSlide === 0 ? ' disabled' : '') + '>' + t('Back') + '</button>';
    if (APP.tourSlide === TOUR_SLIDES.length - 1) html += '<button class="btn primary" data-action="tour-finish">' + t('Start playing') + '</button>';
    else html += '<button class="btn primary" data-action="tour-next">' + t('Next') + '</button>';
    html += '</div><button class="tour-skip" data-action="tour-finish">' + t('Skip the tour') + '</button></div>';
    return html;
  }

  function renderReferenceOverlay() {
    var lesson = lessonById(APP.showReference);
    if (!lesson) return '';
    var diagram;
    if (isSong(lesson)) diagram = songChartHtml(lesson);
    else if (isChord(lesson)) diagram = Graphics.chordDiagram(CURRICULUM.chords[lesson.chord], { showName: false });
    else diagram = Graphics.fretboard(lesson.fret, lesson.string, t(lesson.note));
    var html = '<div class="reference-overlay" data-action="close-reference">';
    html += '<div class="reference-content" data-action="reference-dialog" role="dialog" aria-modal="true" aria-label="' + esc(t('View reference')) + '">';
    html += '<div class="reference-header"><strong>' + esc(lessonTitle(lesson)) + '</strong>';
    html += '<button class="icon-btn" data-action="close-reference" aria-label="' + esc(t('Close')) + '">✕</button></div>';
    html += '<div class="reference-diagram">' + diagram + '</div>';
    html += '<p class="reference-desc">' + esc(t(lesson.description)) + '</p>';
    html += '<p class="reference-prompt">' + esc(t(lesson.prompt)) + '</p>';
    html += '<button class="btn secondary wide" data-action="hear-reference">🔊 ' + t('Hear it') + '</button>';
    return html + '</div></div>';
  }

  function hearReference() {
    var lesson = lessonById(APP.showReference);
    if (!lesson) return;
    if (isSong(lesson)) {
      if (lesson.songKind === 'chord') Audio.playChord(CURRICULUM.chords[lesson.bars[0]]);
      else Audio.pluck(Audio.noteFreq(lesson.notes[0].string, lesson.notes[0].fret));
    } else if (isChord(lesson)) Audio.playChord(CURRICULUM.chords[lesson.chord]);
    else Audio.play(lesson.freq);
  }

  // ── PLAN / REPORT ────────────────────────────────────────────────────
  function renderPlanCard() {
    var plan = getPlan();
    if (!plan.items.length) return '';
    var done = plan.items.filter(function (item) { return item.done; }).length;
    var html = '<section class="plan-card' + (done === plan.items.length ? ' plan-card-done' : '') + '">';
    html += '<div class="plan-header"><div class="plan-title">' + t("Today's Plan") + '</div>';
    html += '<div class="plan-count">' + done + ' / ' + plan.items.length + '</div></div>';
    html += '<div class="plan-items">';
    plan.items.forEach(function (item) {
      html += '<div class="plan-item' + (item.done ? ' plan-item-done' : '') + '">';
      html += '<span class="plan-item-icon">' + (item.done ? '✓' : '•') + '</span>';
      html += '<span class="plan-item-text"><span class="plan-item-name">' + esc(planLabel(item)) + '</span>';
      html += '<span class="plan-item-reason">' + esc(t(item.reason)) + '</span></span>';
      html += item.done
        ? '<span class="plan-item-tag">' + t('Done') + '</span>'
        : '<button class="plan-item-btn" data-action="plan-start" data-id="' + esc(item.id) + '">' + t('Start') + '</button>';
      html += '</div>';
    });
    html += '</div>';
    if (done === plan.items.length) html += '<p class="plan-done-note">' + t('All done — nice work!') + '</p>';
    return html + '</section>';
  }

  var BADGE_INFO = {
    'first-sound': '♪',
    'first-lesson': '★',
    'first-chord': '♬',
    'first-song': '♫',
    'ten-lessons': '🔟',
    'all-lessons': '🏆',
    'streak-seven': '🔥',
    'quick-fingers': '⚡'
  };
  var BADGE_LABELS = {
    'first-sound': 'First sound',
    'first-lesson': 'First lesson',
    'first-chord': 'First chord',
    'first-song': 'First song',
    'ten-lessons': 'Ten lessons',
    'all-lessons': 'Course complete',
    'streak-seven': 'Seven-day streak',
    'quick-fingers': 'Quick fingers'
  };

  function weakRows(type) {
    var list = flatLessons().filter(function (l) { return l.type === type && Progress.isCompleted(l.id); });
    return list.map(function (l) {
      var key = type === 'chord' ? l.chord : l.id;
      var skill = Progress.getSkill(key);
      var acc = skill && skill.total ? Math.round(skill.correct / skill.total * 100) : 60;
      return { lesson: l, acc: acc };
    }).sort(function (a, b) { return a.acc - b.acc; }).slice(0, 3);
  }

  function renderWeakList(type) {
    var rows = weakRows(type);
    if (!rows.length) return '<p class="report-empty">' + t('No practice recorded yet.') + '</p>';
    return rows.map(function (row) {
      return '<div class="weak-row"><span class="weak-name">' + esc(lessonTitle(row.lesson)) + '</span>' +
        '<span class="weak-bar"><span class="weak-bar-fill" style="width:' + row.acc + '%"></span></span>' +
        '<span class="weak-pct">' + row.acc + '%</span></div>';
    }).join('');
  }

  function reportText() {
    var lines = [
      'Preludio Ukulele — ' + t('Progress report'),
      t('Level') + ': ' + Progress.getLevel(),
      t('XP') + ': ' + Progress.getXp(),
      t('Day streak') + ': ' + Progress.getStreak(),
      t('Lessons') + ': ' + Progress.getCompletedCount() + ' / ' + flatLessons().length,
      t('Songs') + ': ' + Progress.getLearnedCount('song') + ' / ' + flatLessons().filter(function (l) { return l.type === 'song'; }).length
    ];
    return lines.join('\n');
  }

  function renderReport() {
    var total = flatLessons().length;
    var songs = flatLessons().filter(function (l) { return l.type === 'song'; }).length;
    var html = '<div class="screen report-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="back-map" aria-label="' + esc(t('Back')) + '">←</button>';
    html += '<div class="header-title">' + t('Progress report') + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body report-body">';
    html += '<div class="report-hero"><div class="report-avatar">♪</div><div><h1 class="lesson-title">' + t('Progress report') + '</h1>';
    html += '<p class="report-date">' + t('Keep going — every note counts.') + '</p></div></div>';
    html += '<div class="stats-row">';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getCompletedCount() + '</div><div class="stat-label">' + t('Lessons') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getLearnedCount('song') + '/' + songs + '</div><div class="stat-label">' + t('Songs') + '</div></div>';
    html += '<div class="stat-card"><div class="stat-value">' + Progress.getXp() + '</div><div class="stat-label">' + t('XP') + '</div></div>';
    html += '</div>';
    html += '<div class="report-section-label">' + t('Your path') + '</div>';
    CURRICULUM.units.forEach(function (unit) {
      var done = unit.lessons.filter(function (l) { return Progress.isCompleted(l.id); }).length;
      var pct = Math.round(done / unit.lessons.length * 100);
      html += '<div class="report-card"><div class="report-card-head"><span class="report-card-name">' + esc(t(unit.title)) + '</span>';
      html += '<span class="report-card-line">' + done + '/' + unit.lessons.length + '</span></div>';
      html += '<div class="report-bar-track"><div class="report-bar-fill" style="width:' + pct + '%"></div></div></div>';
    });
    html += '<div class="report-section-label">' + t('Focus areas') + '</div>';
    html += '<div class="weak-card"><div class="weak-title">' + t('Notes') + '</div>' + renderWeakList('note') + '</div>';
    html += '<div class="weak-card"><div class="weak-title">' + t('Chords') + '</div>' + renderWeakList('chord') + '</div>';
    html += '<div class="report-section-label">' + t('Badges') + '</div>';
    html += '<div class="badges-grid">';
    Object.keys(BADGE_INFO).forEach(function (id) {
      var earned = Progress.hasBadge(id);
      html += '<div class="badge' + (earned ? ' badge-earned' : ' badge-locked') + '" title="' + esc(t(BADGE_LABELS[id])) + '">';
      html += '<span class="badge-icon">' + BADGE_INFO[id] + '</span><span class="badge-name">' + esc(t(BADGE_LABELS[id])) + '</span></div>';
    });
    html += '</div>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn secondary" data-action="copy-report">' + t('Copy summary') + '</button>';
    html += '<button class="btn secondary" data-action="print-report">' + t('Print') + '</button></div>';
    return html + '</div>';
  }

  // ── LESSON ─────────────────────────────────────────────────────────────
  function startLesson(id) {
    var lesson = lessonById(id);
    if (!lesson || !Progress.isUnlocked(id)) return;
    stopSong();
    stopCountIn();
    Practice.stopAll();
    stopPlayGate();
    stopDrill();
    APP.showReference = null;
    APP.lessonId = id;
    if (lesson.type === 'parts') {
      APP.screen = 'parts';
      render();
      return;
    }
    APP.phase = 'present';
    APP.quiz = null;
    APP.wrongCount = 0;
    APP.lastStars = 0;
    APP.lastXp = 0;
    APP.lastWasFirst = false;
    APP.screen = 'lesson';
    render();
  }

  function goMap() {
    stopSong();
    stopCountIn();
    Practice.stopAll();
    stopPlayGate();
    stopDrill();
    APP.screen = 'map';
    APP.lessonId = null;
    APP.showReference = null;
    APP.phase = 'present';
    APP.quiz = null;
    render();
  }

  function renderLesson() {
    var lesson = lessonById(APP.lessonId);
    if (!lesson) { goMap(); return ''; }
    var body;
    if (APP.phase === 'present') body = isSong(lesson) ? renderSongPresent(lesson) : renderPresent(lesson);
    else if (APP.phase === 'quiz') body = renderQuiz(lesson);
    else if (APP.phase === 'play') body = isSong(lesson) ? renderSongPlay(lesson) : renderPlay(lesson);
    else body = renderComplete(lesson);
    return '<div class="screen lesson-screen">' + renderLessonHeader() + body + '</div>';
  }

  function renderLessonHeader() {
    var pct = { present: 25, quiz: 50, play: 75, complete: 100 }[APP.phase] || 25;
    return '<header class="lesson-header">' +
      '<button class="icon-btn" data-action="back-map" aria-label="' + esc(t('Back')) + '">✕</button>' +
      '<div class="lesson-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="' + esc(t('Continue')) + '"><div class="lesson-progress-fill" style="width:' + pct + '%"></div></div>' +
      '</header>';
  }

  function renderPresent(lesson) {
    var diagram = isChord(lesson)
      ? Graphics.chordDiagram(CURRICULUM.chords[lesson.chord], { showName: false })
      : Graphics.fretboard(lesson.fret, lesson.string, t(lesson.note));
    return '<div class="lesson-body">' +
      '<div class="kicker">' + t(isChord(lesson) ? 'New chord' : 'New note') + '</div>' +
      '<h1 class="lesson-title">' + esc(lessonTitle(lesson)) + '</h1>' +
      '<div class="diagram-wrap">' + diagram + '</div>' +
      '<p class="lesson-desc">' + esc(t(lesson.description)) + '</p>' +
      '<div class="prompt-box"><strong>' + t('How to play it') + '</strong><span>' + esc(t(lesson.prompt)) + '</span></div>' +
      '<button class="btn secondary" data-action="hear">🔊 ' + t('Hear it') + '</button>' +
      '</div>' +
      '<div class="action-bar"><button class="btn primary wide" data-action="goto-quiz">' + t('Continue') + '</button></div>';
  }

  // ── SONGS ──────────────────────────────────────────────────────────────
  function songSpeedLabelText(lesson) {
    var pct = Math.round(APP.songSpeed * 100);
    var bpm = Math.round(lesson.bpm * APP.songSpeed);
    return pct + '% (' + bpm + ' BPM)';
  }

  function renderSongSpeedControl(lesson, disabled) {
    return '<div class="song-speed-control">' +
      '<button class="btn-speed" data-action="song-speed-down" aria-label="' + esc(t('Slower')) + '"' + (disabled || APP.songSpeed <= SPEED_MIN ? ' disabled' : '') + '>−</button>' +
      '<span class="song-speed-label">' + songSpeedLabelText(lesson) + '</span>' +
      '<button class="btn-speed" data-action="song-speed-up" aria-label="' + esc(t('Faster')) + '"' + (disabled || APP.songSpeed >= SPEED_MAX ? ' disabled' : '') + '>+</button>' +
      '</div>';
  }

  function countInOverlayHtml() {
    return '<div class="count-in-overlay" id="song-count-in" aria-hidden="true"><div class="count-in-beats">' +
      '<span data-ci="0">1</span><span data-ci="1">2</span><span data-ci="2">3</span><span data-ci="3">4</span>' +
      '</div></div>';
  }

  function songChartHtml(lesson) {
    if (lesson.songKind === 'melody') {
      return '<div class="song-tab-wrap">' + Graphics.tab(lesson, { title: lessonTitle(lesson), ariaLabel: t('Tablature') }) + '</div>';
    }
    return Graphics.songChart(lesson, { strumLabel: t('Strum') });
  }

  function renderSongChordGuide(lesson) {
    var unique = [];
    lesson.bars.forEach(function (name) { if (unique.indexOf(name) === -1) unique.push(name); });
    var html = '<details class="song-chord-guide"><summary>' + esc(t('Chord guide')) + '</summary>';
    html += '<div class="song-chord-grid">';
    unique.forEach(function (name) {
      html += '<div class="song-chord-card">';
      html += '<div class="song-chord-name">' + esc(name) + '</div>';
      html += Graphics.chordDiagram(CURRICULUM.chords[name], { showName: false });
      html += '<button class="btn secondary btn-small" data-action="hear-chord" data-chord="' + esc(name) + '">🔊 ' + t('Hear it') + '</button>';
      html += '</div>';
    });
    html += '</div></details>';
    return html;
  }

  function renderSongPresent(lesson) {
    var isMelody = lesson.songKind === 'melody';
    var playing = APP.song.active && APP.song.lessonId === lesson.id;
    var finished = APP.song.finished && APP.song.lessonId === lesson.id;
    var playLabel = finished
      ? '↻ ' + t(isMelody ? 'Replay the melody' : 'Replay the song')
      : '▶ ' + t(isMelody ? 'Play the melody' : 'Play the song');
    var playAction = finished ? 'song-replay' : 'song-play';

    var html = '<div class="lesson-body">';
    html += '<div class="kicker">' + t(isMelody ? 'New melody' : 'New song') + '</div>';
    html += '<h1 class="lesson-title">' + esc(lessonTitle(lesson)) + '</h1>';
    html += '<p class="lesson-desc">' + esc(t(lesson.description)) + '</p>';
    html += '<div class="song-chart-wrap">' + songChartHtml(lesson);
    if (playing) html += countInOverlayHtml();
    html += '</div>';
    html += '<div class="song-controls">';
    html += '<button class="btn secondary" data-action="' + playAction + '"' + (playing ? ' disabled' : '') + '>' + playLabel + '</button>';
    if (playing) html += '<button class="btn secondary" data-action="song-stop">' + t('Stop') + '</button>';
    html += renderSongSpeedControl(lesson, playing);
    html += '</div>';
    if (!isMelody) html += renderSongChordGuide(lesson);
    html += '<div class="prompt-box"><strong>' + t('How to play it') + '</strong><span>' + esc(t(lesson.prompt)) + '</span></div>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn primary wide" data-action="goto-quiz">' + t('Continue') + '</button></div>';
    return html;
  }

  function renderSongPlay(lesson) {
    var isMelody = lesson.songKind === 'melody';
    var playing = APP.song.active && APP.song.lessonId === lesson.id;
    var html = '<div class="lesson-body">';
    html += '<div class="kicker">' + t('Your turn') + '</div>';
    html += '<h1 class="lesson-title">' + esc(lessonTitle(lesson)) + '</h1>';
    html += '<div class="song-chart-wrap">' + songChartHtml(lesson);
    if (playing || APP.countIn.active) html += countInOverlayHtml();
    html += '</div>';
    html += '<div class="song-controls">';
    html += '<button class="btn secondary" data-action="song-count-in"' + (APP.countIn.active || playing ? ' disabled' : '') + '>▶ ' + t(APP.countIn.done ? 'Count-in again' : 'Start count-in') + '</button>';
    html += '<button class="btn secondary" data-action="song-hear"' + (playing ? ' disabled' : '') + '>🔊 ' + t(isMelody ? 'Hear the melody' : 'Hear the song') + '</button>';
    if (playing) html += '<button class="btn secondary" data-action="song-stop">' + t('Stop') + '</button>';
    html += renderSongSpeedControl(lesson, playing || APP.countIn.active);
    html += '</div>';
    html += '<p class="hint">' + t(isMelody ? 'Play each note on the C string. The tab shows the fret numbers.' : 'Strum the chord shown in each bar. Keep your hand moving.') + '</p>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn primary wide" data-action="complete-lesson">' + t('I played it') + '</button></div>';
    return html;
  }

  function buildSongQuiz(lesson) {
    if (lesson.songKind === 'melody') {
      var pick = lesson.notes[Math.floor(Math.random() * lesson.notes.length)];
      var correct = pick.note;
      var pool = [];
      lesson.notes.forEach(function (n) {
        if (n.note !== correct && pool.indexOf(n.note) === -1) pool.push(n.note);
      });
      ['C', 'D', 'E', 'F', 'G', 'A', 'B'].forEach(function (n) {
        if (n !== correct && pool.indexOf(n) === -1) pool.push(n);
      });
      shuffleArray(pool);
      return {
        correct: correct,
        options: shuffleArray([correct].concat(pool.slice(0, 3))),
        selected: null,
        wrong: [],
        diagram: Graphics.fretboard(pick.fret, pick.string, ''),
        prompt: 'Which note is this?',
        translateOptions: true
      };
    }
    var chords = [];
    lesson.bars.forEach(function (name) { if (chords.indexOf(name) === -1) chords.push(name); });
    var chord = chords[Math.floor(Math.random() * chords.length)];
    var chordPool = chords.filter(function (name) { return name !== chord; });
    Object.keys(CURRICULUM.chords).forEach(function (name) {
      if (name !== chord && chordPool.indexOf(name) === -1) chordPool.push(name);
    });
    shuffleArray(chordPool);
    return {
      correct: chord,
      options: shuffleArray([chord].concat(chordPool.slice(0, 3))),
      selected: null,
      wrong: [],
      diagram: Graphics.chordDiagram(CURRICULUM.chords[chord], { showName: false }),
      prompt: 'Which chord is this?',
      translateOptions: false
    };
  }

  function shuffleArray(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list;
  }

  function buildQuiz(lesson) {
    if (isSong(lesson)) return buildSongQuiz(lesson);
    var chordLesson = isChord(lesson);
    var correct = chordLesson ? lesson.chord : lesson.note;
    var pool;
    if (chordLesson) {
      pool = Object.keys(CURRICULUM.chords).filter(function (n) { return n !== correct; });
    } else if (lesson.quizKind === 'string') {
      pool = ['G', 'C', 'E', 'A'].filter(function (n) { return n !== correct; });
    } else {
      pool = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].filter(function (n) { return n !== correct; });
    }
    shuffleArray(pool);
    return {
      correct: correct,
      options: shuffleArray([correct].concat(pool.slice(0, 3))),
      selected: null,
      wrong: [],
      diagram: chordLesson
        ? Graphics.chordDiagram(CURRICULUM.chords[lesson.chord], { showName: false })
        : Graphics.fretboard(lesson.fret, lesson.string, ''),
      prompt: chordLesson ? 'Which chord is this?' : (lesson.quizKind === 'string' ? 'Which string is this?' : 'Which note is this?'),
      translateOptions: !chordLesson
    };
  }

  function renderQuiz(lesson) {
    var q = APP.quiz || (APP.quiz = buildQuiz(lesson));

    var optionsHtml = q.options.map(function (opt) {
      var cls = 'quiz-option';
      if (q.wrong.indexOf(opt) !== -1) cls += ' wrong';
      if (q.selected === opt) cls += (opt === q.correct ? ' correct' : ' wrong');
      var label = q.translateOptions ? t(opt) : opt;
      return '<button class="' + cls + '" data-action="quiz-answer" data-value="' + esc(opt) + '"' + (q.wrong.indexOf(opt) !== -1 ? ' disabled' : '') + '>' + esc(label) + '</button>';
    }).join('');

    var feedback = '';
    if (q.selected === q.correct) feedback = '<div class="feedback correct" role="status" aria-live="polite">✓ ' + t('Correct!') + '</div>';
    else if (q.selected) feedback = '<div class="feedback wrong" role="status" aria-live="polite">' + t('Not quite — try again.') + '</div>';
    else feedback = '<div class="feedback" role="status" aria-live="polite"></div>';

    return '<div class="lesson-body">' +
      '<div class="kicker">' + t('Quick check') + '</div>' +
      '<h1 class="lesson-title">' + t(q.prompt) + '</h1>' +
      '<div class="diagram-wrap quiz-diagram">' + q.diagram + '</div>' +
      '<div class="quiz-options">' + optionsHtml + '</div>' +
      feedback +
      '</div>' +
      '<div class="action-bar"><button class="btn primary wide" data-action="goto-play" ' + (q.selected === q.correct ? '' : 'disabled') + '>' + t('Continue') + '</button></div>';
  }

  function answerQuiz(value) {
    var q = APP.quiz;
    if (!q || q.selected === q.correct) return;
    q.selected = value;
    if (value !== q.correct) {
      if (q.wrong.indexOf(value) === -1) q.wrong.push(value);
      APP.wrongCount++;
    }
  }

  function playStatusMessage() {
    var state = MicGate.state().state;
    if (state === 'heard') return 'Heard it! ✓';
    if (state === 'playing') return 'Playing…';
    if (state === 'missed') return 'I didn’t hear that note — try again, or continue below.';
    if (state === 'unavailable') return 'Microphone unavailable — you can continue below.';
    if (state === 'not-supported') return 'Microphone not available — you can continue below.';
    if (state === 'listening') return 'Play it now — I’m listening…';
    return 'Tap Start, then play along on the count.';
  }

  function renderPlay(lesson) {
    if (!isChord(lesson)) return renderNotePlay(lesson);
    var diagram = Graphics.chordDiagram(CURRICULUM.chords[lesson.chord], { showName: false });
    return '<div class="lesson-body">' +
      '<div class="kicker">' + t('Your turn') + '</div>' +
      '<h1 class="lesson-title">' + esc(lessonTitle(lesson)) + '</h1>' +
      '<div class="diagram-wrap">' + diagram + '</div>' +
      '<p class="lesson-desc">' + esc(t(lesson.prompt)) + '</p>' +
      '<button class="btn secondary" data-action="hear">🔊 ' + t('Hear it') + '</button>' +
      '<p class="hint">' + t('Take your time. When you are ready, mark it complete.') + '</p>' +
      '</div>' +
      '<div class="action-bar"><button class="btn primary wide" data-action="complete-lesson">' + t('I played it') + '</button></div>';
  }

  function renderNotePlay(lesson) {
    var gate = MicGate.state();
    var canConfirm = APP.micGatePassed || APP.gateBypassed;
    var fallback = gate.state === 'missed' || gate.state === 'unavailable' || gate.state === 'not-supported';
    var statusClass = gate.state === 'heard' ? ' ok' : (fallback ? ' warn' : '');
    var diagram = Graphics.fretboard(lesson.fret, lesson.string, t(lesson.note));

    var html = '<div class="lesson-body">';
    html += '<div class="kicker">' + t('Your turn') + '</div>';
    html += '<h1 class="lesson-title">' + esc(lessonTitle(lesson)) + '</h1>';
    html += '<div class="diagram-wrap">' + diagram + '</div>';
    html += '<p class="lesson-desc">' + esc(t(lesson.prompt)) + '</p>';
    html += '<div class="play-status' + statusClass + '" id="play-status" role="status" aria-live="polite">' + esc(t(playStatusMessage())) + '</div>';
    html += '<div class="play-controls">';
    html += '<button class="btn secondary" data-action="hear">🔊 ' + t('Hear it') + '</button>';
    if (!canConfirm) {
      html += '<button class="btn secondary" data-action="play-start"' + (APP.countActive ? ' disabled' : '') + '>▶ ' +
        esc(t(gate.state === 'idle' ? 'Start count-in' : 'Try again')) + '</button>';
    }
    html += '</div>';
    html += '<p class="hint">' + t('Play the note after the count. We’ll listen for it.') + '</p>';
    html += '</div>';
    html += '<div class="action-bar gate-bar">';
    html += '<button class="btn primary wide" data-action="play-confirm"' + (canConfirm ? '' : ' disabled') + '>' + t('I played it!') + '</button>';
    if (fallback && !canConfirm) {
      html += '<button class="btn secondary wide" data-action="play-confirm-anyway">' + t('Continue anyway') + '</button>';
    }
    return html + '</div>';
  }

  function completeCurrentLesson() {
    var lesson = lessonById(APP.lessonId);
    if (!lesson) return;
    if (!isChord(lesson) && !isSong(lesson) && !APP.micGatePassed && !APP.gateBypassed) return;
    stopSong();
    stopCountIn();
    stopPlayGate();
    var stars = Math.max(1, 3 - APP.wrongCount);
    var result = Progress.completeLesson(lesson.id, stars);
    APP.lastStars = result.bestStars;
    APP.lastXp = result.xpGain;
    APP.lastWasFirst = result.first;
    markPlanDone(function (item) { return item.kind === 'lesson' && item.ref === lesson.id; });
    announceBadges(Progress.evaluateBadges());
    APP.phase = 'complete';
    render();
  }

  function renderComplete(lesson) {
    var stars = APP.lastStars || 0;
    var next = Progress.getNextLesson();
    var html = '<div class="complete-layout">';
    html += '<div class="complete-stars">' + starsHtml(stars) + '</div>';
    html += '<div class="complete-xp">' + (APP.lastXp > 0 ? '+' + APP.lastXp + ' XP' : t('Practice rep')) + '</div>';
    html += '<h1 class="complete-title">' + t(APP.lastWasFirst ? 'Lesson complete!' : 'Review complete!') + '</h1>';
    html += '<p class="complete-sub">' + esc(lessonTitle(lesson)) + '</p>';
    html += '<div class="complete-actions">';
    if (next) html += '<button class="btn primary wide" data-action="next-lesson">' + t('Next lesson') + '</button>';
    html += '<button class="btn secondary wide" data-action="back-map">' + t('Back to map') + '</button>';
    html += '</div></div>';
    return html;
  }

  // ── NOTE-LESSON MIC GATE ────────────────────────────────────────────
  function setPlayStatus(message, kind) {
    var node = document.getElementById('play-status');
    if (!node) return;
    node.textContent = t(message);
    node.className = 'play-status' + (kind ? ' ' + kind : '');
  }

  function stopPlayCountdown() {
    APP.countTimers.forEach(function (id) { clearTimeout(id); });
    APP.countTimers = [];
    APP.countActive = false;
    if (APP.countBus) { Audio.stopBus(APP.countBus); APP.countBus = null; }
  }

  function stopPlayGate() {
    stopPlayCountdown();
    MicGate.stop();
    APP.micGatePassed = false;
    APP.gateBypassed = false;
  }

  function startPlayCountdown(lesson, request) {
    stopPlayCountdown();
    APP.micGatePassed = false;
    APP.gateBypassed = false;
    var ctx = Audio.init();
    if (!ctx) return;
    APP.countActive = true;
    APP.countBus = Audio.createBus();
    var beat = 750;
    var labels = ['Get ready…', '1…', '2…', '3…', '4…'];
    labels.forEach(function (label, i) {
      APP.countTimers.push(setTimeout(function () {
        setPlayStatus(label);
        if (i > 0) Audio.click(false, 0, APP.countBus);
      }, i * beat));
    });
    APP.countTimers.push(setTimeout(function () {
      setPlayStatus('Go!');
      Audio.click(true, 0, APP.countBus);
    }, 4 * beat));
    APP.countTimers.push(setTimeout(function () {
      APP.countActive = false;
      Audio.stopBus(APP.countBus);
      APP.countBus = null;
      setPlayStatus('Play it now — I’m listening…');
      MicGate.start(lesson, request, { onChange: function () {
        if (MicGate.state().state === 'heard') APP.micGatePassed = true;
        render(true);
      } });
    }, 4 * beat + 450));
    render(true);
  }

  function hearCurrent() {
    var lesson = lessonById(APP.lessonId);
    if (!lesson) return;
    if (isSong(lesson)) { playSong(lesson); return; }
    if (isChord(lesson)) Audio.playChord(CURRICULUM.chords[lesson.chord]);
    else Audio.play(lesson.freq);
  }

  // ── SONG PLAYBACK ──────────────────────────────────────────────────────
  function playSong(lesson) {
    if (!lesson || !isSong(lesson) || APP.song.active) return;
    var ctx = Audio.init();
    if (!ctx) return;
    stopSong();
    stopCountIn();

    // Put the chart into its playing state before scheduling audio, so the
    // count-in starts with the overlay already on screen.
    APP.song = {
      active: true,
      finished: false,
      lessonId: lesson.id,
      bus: null,
      raf: null,
      startAt: 0,
      songStart: 0,
      beatSec: 0,
      totalBeats: 0,
      beatsPerBar: lesson.timeSig.num,
      lastBeat: -1,
      noteStarts: null,
      noteDurations: null
    };
    render(true);

    var beatSec = 60 / (lesson.bpm * APP.songSpeed);
    var countInBeats = 4;
    var startAt = ctx.currentTime + 0.18;
    var songStart = startAt + countInBeats * beatSec;
    var bus = Audio.createBus();
    var totalBeats = 0;
    var noteStarts = null;
    var noteDurations = null;

    if (lesson.songKind === 'chord') {
      var beatsPerBar = lesson.timeSig.num;
      totalBeats = lesson.bars.length * beatsPerBar;
      lesson.bars.forEach(function (name, bar) {
        var chord = CURRICULUM.chords[name];
        if (!chord) return;
        var freqs = Audio.chordFreqs(chord);
        lesson.strum.forEach(function (dir, beatInBar) {
          if (dir === '-') return;
          var beat = bar * beatsPerBar + beatInBar;
          var when = (songStart - ctx.currentTime) + beat * beatSec;
          Audio.strum(freqs, {
            down: dir !== 'U',
            gain: dir === 'U' ? 0.22 : 0.34,
            when: when,
            dest: bus
          });
        });
      });
    } else {
      noteStarts = [];
      noteDurations = [];
      var cum = 0;
      lesson.notes.forEach(function (n) {
        noteStarts.push(cum);
        noteDurations.push(n.beats);
        var when = (songStart - ctx.currentTime) + cum * beatSec;
        Audio.pluck(Audio.noteFreq(n.string, n.fret), when, 0.4, bus);
        cum += n.beats;
      });
      totalBeats = cum;
    }

    for (var i = 0; i < countInBeats; i++) {
      Audio.click(i === 0, (startAt - ctx.currentTime) + i * beatSec, bus);
    }

    APP.song.bus = bus;
    APP.song.startAt = startAt;
    APP.song.songStart = songStart;
    APP.song.beatSec = beatSec;
    APP.song.totalBeats = totalBeats;
    APP.song.noteStarts = noteStarts;
    APP.song.noteDurations = noteDurations;
    APP.song.raf = requestAnimationFrame(songTick);
  }

  function songTick() {
    var s = APP.song;
    if (!s.active) return;
    var ctx = Audio.getContext();
    if (!ctx) return;
    var now = ctx.currentTime;
    if (now < s.songStart) {
      var countBeat = Math.floor((now - s.startAt) / s.beatSec);
      updateCountInBeat(Math.max(0, Math.min(3, countBeat)));
    } else {
      var overlay = document.getElementById('song-count-in');
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      var elapsed = now - s.songStart;
      var beat = Math.floor(elapsed / s.beatSec);
      if (beat !== s.lastBeat) {
        s.lastBeat = beat;
        highlightSongBeat(beat);
      }
      if (elapsed >= s.totalBeats * s.beatSec) {
        finishSong();
        return;
      }
    }
    s.raf = requestAnimationFrame(songTick);
  }

  function highlightSongBeat(beat) {
    var lesson = lessonById(APP.song.lessonId);
    if (!lesson) return;
    if (lesson.songKind === 'chord') {
      var bar = Math.floor(beat / APP.song.beatsPerBar);
      var beatInBar = beat % APP.song.beatsPerBar;
      var bars = document.querySelectorAll('.song-bar');
      for (var i = 0; i < bars.length; i++) {
        var isActive = Number(bars[i].getAttribute('data-bar')) === bar;
        bars[i].classList.toggle('active', isActive);
        var dots = bars[i].querySelectorAll('.song-beat');
        for (var j = 0; j < dots.length; j++) {
          dots[j].classList.toggle('active', isActive && j === beatInBar);
        }
      }
    } else {
      var idx = -1;
      var starts = APP.song.noteStarts || [];
      var durs = APP.song.noteDurations || [];
      for (var k = 0; k < starts.length; k++) {
        if (beat >= starts[k] && beat < starts[k] + durs[k]) { idx = k; break; }
      }
      var groups = document.querySelectorAll('.tab-note');
      for (var m = 0; m < groups.length; m++) {
        groups[m].classList.toggle('active', Number(groups[m].getAttribute('data-note-index')) === idx);
      }
    }
  }

  function finishSong() {
    var s = APP.song;
    s.active = false;
    s.finished = true;
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = null;
    if (s.bus) Audio.stopBus(s.bus);
    s.bus = null;
    var overlay = document.getElementById('song-count-in');
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    render(true);
  }

  function stopSong() {
    var s = APP.song;
    if (!s) return;
    s.active = false;
    s.finished = false;
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = null;
    if (s.bus) Audio.stopBus(s.bus);
    s.bus = null;
    s.lastBeat = -1;
    s.noteStarts = null;
    s.noteDurations = null;
    var overlay = document.getElementById('song-count-in');
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  }

  function startCountIn(lesson) {
    if (!lesson || !isSong(lesson) || APP.countIn.active) return;
    var ctx = Audio.init();
    if (!ctx) return;
    stopCountIn();
    var beatSec = 60 / (lesson.bpm * APP.songSpeed);
    var startAt = ctx.currentTime + 0.18;
    var bus = Audio.createBus();
    for (var i = 0; i < 4; i++) {
      Audio.click(i === 0, (startAt - ctx.currentTime) + i * beatSec, bus);
    }
    APP.countIn = {
      active: true,
      done: false,
      raf: null,
      bus: bus,
      startAt: startAt,
      beatSec: beatSec,
      lastBeat: -1
    };
    render(true);
    APP.countIn.raf = requestAnimationFrame(countInTick);
  }

  function countInTick() {
    var c = APP.countIn;
    if (!c.active) return;
    var ctx = Audio.getContext();
    if (!ctx) return;
    var beat = Math.floor((ctx.currentTime - c.startAt) / c.beatSec);
    if (beat !== c.lastBeat) {
      c.lastBeat = beat;
      updateCountInBeat(Math.max(0, Math.min(3, beat)));
    }
    if (beat >= 4) {
      c.active = false;
      c.done = true;
      c.raf = null;
      if (c.bus) Audio.stopBus(c.bus);
      c.bus = null;
      var overlay = document.getElementById('song-count-in');
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      render(true);
      return;
    }
    c.raf = requestAnimationFrame(countInTick);
  }

  function stopCountIn() {
    var c = APP.countIn;
    if (!c) return;
    if (c.raf) cancelAnimationFrame(c.raf);
    c.active = false;
    c.done = false;
    c.raf = null;
    c.lastBeat = -1;
    if (c.bus) Audio.stopBus(c.bus);
    c.bus = null;
    var overlay = document.getElementById('song-count-in');
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  }

  function updateCountInBeat(beat) {
    var spans = document.querySelectorAll('#song-count-in [data-ci]');
    for (var i = 0; i < spans.length; i++) {
      spans[i].classList.toggle('active', i === beat);
    }
  }

  // ── FIRST SOUNDS ───────────────────────────────────────────────────────
  function renderFirstSound() {
    var steps = [
      { title: 'Hold the ukulele', text: 'Rest the body against your chest and let the neck point up and to the left. Keep your strumming hand relaxed.' },
      { title: 'Find the strings', text: 'The four strings are G, C, E, and A. In the horizontal fretboard diagram, they run from bottom to top as G, C, E, A.' },
      { title: 'Strum', text: "Drag your thumb or a felt pick across all four strings. Don't press any frets yet." }
    ];
    var html = '<div class="screen first-sound-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="close-first-sound" aria-label="' + esc(t('Back')) + '">←</button><div class="header-title">' + t('First sounds') + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body">';
    html += '<div class="first-sound-hero"><img class="wordmark-logo-full" src="' + logoSrc() + '" alt="Preludio Ukulele"></div>';
    html += '<h1 class="lesson-title">' + t("Let's make your first sound") + '</h1>';
    html += '<p class="lesson-desc">' + t('A quick guide to holding, finding the strings, and strumming.') + '</p>';
    html += '<ol class="first-sound-steps">';
    steps.forEach(function (step, i) {
      html += '<li class="first-sound-step"><span class="step-num">' + (i + 1) + '</span><div><strong>' + t(step.title) + '</strong><p>' + esc(t(step.text)) + '</p></div></li>';
    });
    html += '</ol>';
    html += '<div class="string-buttons">';
    ['G', 'C', 'E', 'A'].forEach(function (name, i) {
      html += '<button class="string-btn" data-action="hear-open" data-string="' + i + '">' + name + '</button>';
    });
    html += '</div>';
    html += '<button class="btn secondary wide" data-action="hear-strum">🔊 ' + t('Hear a strum') + '</button>';
    html += '<div class="first-sound-tip"><strong>' + t('Tip') + '</strong> ' + esc(t('Short nails on the fretting hand make chords much easier.')) + '</div>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn primary wide" data-action="start-learning">' + t('Start learning') + '</button></div>';
    html += '</div>';
    return html;
  }

  // ── INSTRUMENT READY ──────────────────────────────────────────────────
  function renderReady() {
    var chapter = readyChapter('ukulele');
    var html = '<div class="screen ready-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="close-ready" aria-label="' + esc(readyText(READY_UI.back)) + '">←</button><div class="header-title">' + esc(readyText(READY_UI.careTitle)) + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body">';
    html += '<div class="first-sound-hero"><img class="wordmark-logo-full" src="' + logoSrc() + '" alt="Preludio Ukulele"></div>';
    html += '<h1 class="lesson-title">' + esc(readyText(chapter.title)) + '</h1>';
    html += '<p class="lesson-desc">' + esc(readyText(READY_UI.readyCardSub)) + '</p>';
    html += '<ol class="first-sound-steps">';
    chapter.steps.forEach(function (step, i) {
      html += '<li class="first-sound-step"><span class="step-num">' + (i + 1) + '</span><div><strong>' + esc(readyText(readyStepTitle(step))) + '</strong><p>' + esc(readyText(readyStepText(step))) + '</p></div></li>';
    });
    html += '</ol>';
    html += '<div class="first-sound-tip"><strong>' + esc(readyText(READY_UI.careTitle)) + '</strong> ' + esc(readyText(chapter.care)) + '</div>';
    html += '</div>';
    html += '<div class="action-bar">';
    html += '<button class="btn primary wide" data-action="ready-done">' + esc(readyText(Progress.hasSeenReady() ? READY_UI.back : READY_UI.imReady)) + '</button>';
    html += '</div></div>';
    return html;
  }

  // ── PARTS LESSON ──────────────────────────────────────────────────────
  function renderParts() {
    var lesson = lessonById('parts');
    var parts = (lesson && lesson.parts) ? lesson.parts : [];
    var markers = [
      { n: 1, left: 8, top: 48 }, { n: 2, left: 10, top: 78 }, { n: 3, left: 20, top: 50 },
      { n: 4, left: 31, top: 50 }, { n: 5, left: 42, top: 50 }, { n: 6, left: 60, top: 50 },
      { n: 7, left: 84, top: 76 }, { n: 8, left: 71, top: 50 }, { n: 9, left: 89, top: 50 }
    ];
    var diagram = '<div class="parts-diagram" role="img" aria-label="' + esc(t('A ukulele with nine numbered parts')) + '">';
    diagram += '<img src="images/instruments/ukulele-parts.svg" alt="">';
    markers.forEach(function (m) {
      diagram += '<span class="part-marker" style="left:' + m.left + '%;top:' + m.top + '%">' + m.n + '</span>';
    });
    diagram += '</div>';
    var html = '<div class="screen parts-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="back-map" aria-label="' + esc(t('Back')) + '">←</button><div class="header-title">' + esc(t('Meet your ukulele')) + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body">';
    html += '<h1 class="lesson-title">' + esc(t('Meet your ukulele')) + '</h1>';
    html += '<p class="lesson-desc">' + esc(t('Before you play, get to know the nine parts of your ukulele. Each one has a job when you play.')) + '</p>';
    html += diagram;
    html += '<ol class="parts-list">';
    parts.forEach(function (part, i) {
      html += '<li class="parts-item"><span class="step-num">' + (i + 1) + '</span><div><strong>' + esc(readyText(part.name)) + '</strong><p>' + esc(readyText(part.text)) + '</p></div></li>';
    });
    html += '</ol></div>';
    html += '<div class="action-bar"><button class="btn primary wide" data-action="parts-done">' + esc(t('Done')) + '</button></div>';
    html += '</div>';
    return html;
  }

  // ── CHORD DRILL SCREENS ────────────────────────────────────────────────
  function stopDrill() {
    if (APP.drill && APP.drill.timer) { clearInterval(APP.drill.timer); APP.drill.timer = null; }
    if (APP.drill && APP.drill.listener) { APP.drill.listener.stop(); APP.drill.listener = null; }
    if (APP.drill) APP.drill.running = false;
  }

  function renderDrillList() {
    var cards = DRILLS.map(function (d) {
      var done = Progress.hasDrill(d.id);
      return '<button class="drill-card' + (done ? ' done' : '') + '" data-action="open-chord-drill" data-drill="' + d.id + '">' +
        '<span class="drill-check">' + (done ? '✓' : '♪') + '</span>' +
        '<span class="drill-copy"><strong>' + esc(readyText(d.title)) + '</strong><small>' + esc(readyText(d.desc)) + '</small></span>' +
        '<span class="drill-arrow">›</span></button>';
    }).join('');
    var html = '<div class="screen drill-list-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="back-map" aria-label="' + esc(t('Back')) + '">←</button><div class="header-title">' + esc(readyText(DRILL_UI.title)) + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body">';
    html += '<div class="kicker">' + esc(t('Practice')) + '</div>';
    html += '<h1 class="lesson-title">' + esc(readyText(DRILL_UI.title)) + '</h1>';
    html += '<p class="lesson-desc">' + esc(readyText(DRILL_UI.intro)) + '</p>';
    if (!Progress.coreDrillsDone()) {
      html += '<div class="drill-notice">' + esc(t('Finish the four two-chord drills to unlock songs.')) + '</div>';
    }
    html += '<div class="drill-list">' + cards + '</div>';
    html += '</div></div>';
    return html;
  }

  function updateDrillUI() {
    var d = APP.drill;
    if (!d) return;
    var current = document.getElementById('drill-current');
    var seq = d.seq || [];
    var step = seq[d.index];
    if (current) current.textContent = d.countIn > 0 ? String(d.countIn) : (step && step.chord ? step.chord : readyText(DRILL_UI.switchLabel));
    var beats = document.getElementById('drill-beats');
    if (beats) {
      var marks = beats.querySelectorAll('.drill-beat');
      for (var i = 0; i < marks.length; i++) marks[i].classList.toggle('active', d.countIn === 0 && i === d.beat % 4);
    }
    var progress = document.getElementById('drill-progress');
    if (progress) progress.textContent = d.ran ? readyText(DRILL_UI.done) : '';
    var doneBtn = document.getElementById('drill-done-btn');
    if (doneBtn) doneBtn.disabled = !(d.ran && d.stage === 0 && d.bpm === DRILL_START_BPM);
    var bpm = document.getElementById('drill-bpm');
    if (bpm) bpm.textContent = String(d.bpm);
    var startBtn = document.getElementById('drill-start-btn');
    if (startBtn) startBtn.textContent = readyText(d.running ? DRILL_UI.stop : DRILL_UI.start);
  }

  function setDrillFeedback(text) {
    var node = document.getElementById('drill-feedback');
    if (node) node.textContent = text || '';
  }

  // Listening: each microphone frame is matched against the chord the student
  // should be playing right now. A chord counts as passed once it is heard.
  function onDrillFrame(present, heard, status) {
    var d = APP.drill;
    if (!d || !d.running) return;
    if (status !== 'ok') {
      d.micOn = false;
      setDrillFeedback(readyText(DRILL_UI.fbNoMic));
      updateDrillUI();
      return;
    }
    var step = d.seq[d.index];
    if (!step || !step.chord || d.beat < 1 || !present || !present.length) return;
    var expected = step.chord;
    var best = Chords.matchChord(present, CURRICULUM.chords, expected);
    d.heardSomething = true;
    if (best && best.name === expected) {
      if (!d.passed[expected]) setDrillFeedback(readyText(DRILL_UI.fbMatch).replace('{chord}', expected));
      d.passed[expected] = true;
    } else if (Chords.scoreFor(expected, present, CURRICULUM.chords) >= Chords.minScore) {
      setDrillFeedback(readyText(DRILL_UI.fbAlmost));
    } else if (best) {
      setDrillFeedback(readyText(DRILL_UI.fbWrong).replace('{heard}', best.name).replace('{chord}', expected));
    }
  }

  function finishDrillRun() {
    var d = APP.drill;
    var drillDef = drillById(d.id);
    var allPassed = drillDef.chords.every(function (c) { return d.passed[c]; });
    if (!d.micOn) {
      setDrillFeedback(readyText(DRILL_UI.fbNoMic));
    } else if (allPassed && d.stage === 0 && d.bpm === DRILL_START_BPM) {
      d.verified = true;
      if (Progress.markDrill(d.id, 'verified')) {
        Progress.addXp(10);
        setDrillFeedback(readyText(DRILL_UI.fbVerified));
      }
    } else if (!d.heardSomething) {
      setDrillFeedback(readyText(DRILL_UI.fbNothing));
    }
  }

  function drillTick() {
    var d = APP.drill;
    if (!d || !d.running) return;
    Audio.click((d.countIn > 0 ? d.countIn : d.beat) % 4 === 0, 0.02);
    if (d.countIn > 0) { d.countIn--; updateDrillUI(); return; }
    var step = d.seq[d.index];
    if (!step) { stopDrill(); d.ran = true; finishDrillRun(); updateDrillUI(); return; }
    if (d.beat >= step.beats) { d.index++; d.beat = 0; updateDrillUI(); return; }
    d.beat++;
    updateDrillUI();
  }

  function startDrill() {
    var d = APP.drill;
    if (!d || d.running) return;
    Audio.init();
    d.seq = drillSequence(drillById(d.id), d.stage);
    d.index = 0; d.beat = 0; d.countIn = 4; d.ran = false; d.running = true;
    d.passed = {}; d.heardSomething = false; d.verified = false;
    setDrillFeedback('');
    if (d.micOn) d.listener = Chords.listen(CURRICULUM.chords, onDrillFrame, 150);
    d.timer = setInterval(drillTick, 60000 / d.bpm);
    drillTick();
    updateDrillUI();
  }

  function renderDrill() {
    var d = APP.drill;
    var drill = drillById(d.id);
    var stages = [DRILL_UI.round1, DRILL_UI.round2, DRILL_UI.round3].map(function (label, i) {
      return '<button class="tool-pill' + (i === d.stage ? ' active' : '') + '" data-action="drill-stage" data-stage="' + i + '">' + esc(readyText(label)) + '</button>';
    }).join('');
    var beats = '';
    for (var i = 0; i < 4; i++) beats += '<span class="drill-beat' + (i === 0 ? ' downbeat' : '') + '"></span>';
    var html = '<div class="screen drill-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="drill-back" aria-label="' + esc(t('Back')) + '">←</button><div class="header-title">' + esc(readyText(drill.title)) + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body">';
    html += '<h1 class="lesson-title">' + esc(readyText(drill.title)) + '</h1>';
    html += '<p class="lesson-desc">' + esc(readyText(drill.desc)) + '</p>';
    html += '<div class="drill-stages">' + stages + '</div>';
    html += '<div class="drill-stage"><span class="drill-kicker">' + esc(readyText(DRILL_UI.countIn)) + '</span><div class="drill-current" id="drill-current">4</div><div class="drill-beats" id="drill-beats">' + beats + '</div></div>';
    html += '<div class="metro-row"><button class="tool-step" data-action="drill-bpm-down" aria-label="' + esc(readyText(DRILL_UI.slower)) + '">−</button><span class="metro-value"><span id="drill-bpm">' + d.bpm + '</span> ' + esc(t('BPM')) + '</span><button class="tool-step" data-action="drill-bpm-up" aria-label="' + esc(readyText(DRILL_UI.faster)) + '">+</button></div>';
    html += '<div class="tool-actions"><button class="btn secondary btn-small" id="drill-start-btn" data-action="drill-toggle">' + esc(readyText(d.running ? DRILL_UI.stop : DRILL_UI.start)) + '</button>';
    html += '<button class="btn secondary btn-small" id="drill-mic-btn" data-action="drill-mic" aria-pressed="' + (d.micOn ? 'true' : 'false') + '">' + esc(readyText(d.micOn ? DRILL_UI.micOn : DRILL_UI.micOff)) + '</button></div>';
    html += '<div class="drill-feedback" id="drill-feedback" aria-live="polite"></div>';
    html += '<div class="drill-progress" id="drill-progress"></div>';
    html += '</div>';
    html += '<div class="action-bar"><button class="btn primary wide" id="drill-done-btn" data-action="drill-done" disabled>' + esc(readyText(DRILL_UI.clean)) + '</button></div>';
    html += '</div>';
    return html;
  }

  // ── ONBOARDING ─────────────────────────────────────────────────────────
  function startOnboardingTour() {
    if (!Progress.hasSeenTour()) {
      APP.tourSlide = 0;
      APP.screen = 'tour';
      render();
    } else {
      goMap();
    }
  }

  function showNamePrompt() {
    var overlay = document.createElement('div');
    overlay.className = 'name-overlay';
    var lang = (typeof window.getLang === 'function') ? window.getLang() : 'en';
    var langLabel = lang === 'pt' ? 'PT' : lang === 'fr' ? 'FR' : 'EN';
    overlay.innerHTML = '<div class="name-modal">' +
      '<button class="name-lang" data-action="name-toggle-language" aria-label="' + esc(t('Language')) + '" title="' + esc(t('Language')) + '">' + langLabel + '</button>' +
      '<div class="name-modal-icon"><img src="' + logoSrc() + '" alt="Preludio Ukulele"></div>' +
      '<div class="name-modal-title">' + esc(t('Welcome!')) + '</div>' +
      '<div class="name-modal-sub">' + esc(t("What's your name?")) + '</div>' +
      '<input type="text" class="name-input" placeholder="' + esc(t('Your name...')) + '" maxlength="50" autocomplete="off">' +
      '<button class="btn primary wide name-submit">' + esc(t('Start practicing')) + '</button>' +
      '</div>';
    document.body.appendChild(overlay);

    var input = overlay.querySelector('.name-input');
    if (input) input.focus();

    function submitName() {
      var name = input ? String(input.value || '').trim() : '';
      if (!name) { if (input) input.focus(); return; }
      setStudentName(name);
      overlay.classList.add('fade-out');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        startOnboardingTour();
      }, 280);
    }

    var submit = overlay.querySelector('.name-submit');
    if (submit) submit.addEventListener('click', submitName);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitName(); });
  }

  // ── SETTINGS ───────────────────────────────────────────────────────────
  function renderSettings() {
    var lang = (typeof window.getLang === 'function') ? window.getLang() : 'en';
    function langBtn(code, label) {
      return '<button class="lang-btn' + (lang === code ? ' active' : '') + '" data-action="set-lang" data-lang="' + code + '">' + label + '</button>';
    }
    var html = '<div class="screen settings-screen">';
    html += '<header class="app-header"><button class="icon-btn" data-action="close-settings" aria-label="' + esc(t('Back')) + '">←</button><div class="header-title">' + t('Settings') + '</div><div class="header-spacer"></div></header>';
    html += '<div class="lesson-body settings-body">';
    html += '<div class="settings-section"><h2>' + t('Language') + '</h2><div class="lang-buttons">';
    html += langBtn('en', 'English (Canada)');
    html += langBtn('pt', 'Português (Brasil)');
    html += langBtn('fr', 'Français (Canada)');
    html += '</div></div>';
    html += '<div class="settings-section"><h2>' + t('Student name') + '</h2>';
    html += '<div class="settings-row"><input type="text" id="settings-name-input" class="settings-input" value="' + esc(getStudentName()) + '" maxlength="50" autocomplete="off">';
    html += '<button class="btn secondary" data-action="save-settings-name">' + t('Save') + '</button></div></div>';
    html += '<div class="settings-section"><h2>' + t('Appearance') + '</h2>';
    html += '<button class="btn secondary wide" data-action="toggle-theme">' +
      (getSavedTheme() === 'dark' ? t('Switch to light theme') : t('Switch to dark theme')) + '</button>';
    html += '</div>';
    if (installPrompt) {
      html += '<div class="settings-section"><h2>' + t('Install app') + '</h2>';
      html += '<button class="btn secondary wide" data-action="install-app">' + t('Install app') + '</button>';
      html += '<p class="settings-note">' + t('Add Preludio Ukulele to your home screen.') + '</p>';
      html += '</div>';
    }
    html += '<div class="settings-section"><h2>' + t('Practice') + '</h2>';
    html += '<button class="btn secondary wide" data-action="open-first-sound">♪ ' + t('Replay first sounds') + '</button>';
    html += '<button class="btn danger wide" data-action="reset-progress">' + t('Reset all progress') + '</button>';
    html += '<p class="settings-note">' + t('Progress is saved on this device.') + '</p>';
    html += '</div>';
    html += '</div></div>';
    return html;
  }

  // ── EVENTS ─────────────────────────────────────────────────────────────
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!target) return;
    var action = target.getAttribute('data-action');

    if (action === 'open-lesson') startLesson(target.getAttribute('data-id'));
    else if (action === 'plan-start') {
      var item = getPlan().items.filter(function (i) { return i.id === target.getAttribute('data-id'); })[0];
      if (item && !item.done) {
        if (item.kind === 'game') Practice.startGame(item.ref);
        else startLesson(item.ref);
      }
    }
    else if (action === 'open-report') { APP.screen = 'report'; render(); }
    else if (action === 'open-song-library') { APP.screen = 'song-library'; render(); }
    else if (action === 'open-digest') { Progress.setDigestSeen(digestData().key); APP.screen = 'digest'; render(); }
    else if (action === 'dismiss-digest') { Progress.setDigestSeen(digestData().key); render(true); }
    else if (action === 'close-digest') goMap();
    else if (action === 'digest-goal') { Progress.setWeeklyGoal(Number(target.getAttribute('data-min'))); render(true); }
    else if (action === 'copy-digest') {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(digestText(digestData())).then(function () { showToast(t('Summary copied.')); }).catch(function () {});
      }
    }
    else if (action === 'print-digest') { window.print(); }
    else if (action === 'open-tour') { APP.tourSlide = 0; APP.screen = 'tour'; render(); }
    else if (action === 'tour-next') { APP.tourSlide = Math.min(TOUR_SLIDES.length - 1, APP.tourSlide + 1); render(true); }
    else if (action === 'tour-back') { APP.tourSlide = Math.max(0, APP.tourSlide - 1); render(true); }
    else if (action === 'tour-finish' || action === 'tour-skip') { Progress.markTourSeen(); goMap(); }
    else if (action === 'open-reference') { APP.showReference = target.getAttribute('data-id'); render(true); }
    else if (action === 'close-reference') { APP.showReference = null; render(true); }
    else if (action === 'hear-reference') hearReference();
    else if (action === 'copy-report') {
      var text = reportText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { showToast(t('Summary copied.')); }).catch(function () {});
      }
    }
    else if (action === 'print-report') { window.print(); }
    else if (action === 'back-map') goMap();
    else if (action === 'goto-quiz') { stopSong(); stopCountIn(); APP.phase = 'quiz'; APP.quiz = null; APP.wrongCount = 0; render(); }
    else if (action === 'quiz-answer') { answerQuiz(target.getAttribute('data-value')); render(true); }
    else if (action === 'goto-play') { stopSong(); stopCountIn(); stopPlayGate(); APP.phase = 'play'; render(); }
    else if (action === 'complete-lesson') completeCurrentLesson();
    else if (action === 'play-confirm') completeCurrentLesson();
    else if (action === 'play-confirm-anyway') { APP.gateBypassed = true; completeCurrentLesson(); }
    else if (action === 'play-start') {
      var playLesson = lessonById(APP.lessonId);
      if (playLesson && !isChord(playLesson) && !isSong(playLesson)) {
        stopPlayGate();
        startPlayCountdown(playLesson, MicGate.prewarm());
      }
    }
    else if (action === 'next-lesson') { var next = Progress.getNextLesson(); if (next) startLesson(next.id); else goMap(); }
    else if (action === 'hear') hearCurrent();
    else if (action === 'song-play' || action === 'song-replay' || action === 'song-hear') { playSong(lessonById(APP.lessonId)); }
    else if (action === 'song-stop') { stopSong(); render(true); }
    else if (action === 'song-count-in') { startCountIn(lessonById(APP.lessonId)); }
    else if (action === 'song-speed-down' || action === 'song-speed-up') {
      var delta = action === 'song-speed-up' ? SPEED_STEP : -SPEED_STEP;
      APP.songSpeed = clampSpeed(APP.songSpeed + delta);
      setSavedSongSpeed(APP.songSpeed);
      render(true);
    }
    else if (action === 'hear-chord') {
      var chordName = target.getAttribute('data-chord');
      if (CURRICULUM.chords[chordName]) Audio.playChord(CURRICULUM.chords[chordName]);
    }
    else if (action === 'open-practice' || action === 'open-hub') { APP.screen = 'hub'; render(); }
    else if (action === 'open-first-sound') { APP.screen = 'first-sound'; render(); }
    else if (action === 'close-first-sound') goMap();
    else if (action === 'open-ready') { APP.screen = 'ready'; render(); }
    else if (action === 'close-ready') goMap();
    else if (action === 'parts-done') {
      var result = Progress.completeLesson('parts', 3);
      showToast((result.first ? t('Lesson complete!') : t('Review complete!')) + (result.xpGain > 0 ? ' +' + result.xpGain + ' XP' : ''));
      goMap();
    }
    else if (action === 'open-chord-drills') { APP.screen = 'drill-list'; render(); }
    else if (action === 'open-chord-drill') {
      stopDrill();
      APP.drill = { id: target.getAttribute('data-drill') || 'c-am', bpm: DRILL_START_BPM, stage: 0, seq: [], index: 0, beat: 0, countIn: 4, ran: false, running: false, timer: null, micOn: true, passed: {}, heardSomething: false, verified: false, listener: null };
      APP.screen = 'drill';
      render();
    }
    else if (action === 'drill-back') { stopDrill(); APP.screen = 'drill-list'; render(); }
    else if (action === 'drill-toggle') { if (APP.drill && APP.drill.running) stopDrill(); else startDrill(); updateDrillUI(); }
    else if (action === 'drill-mic') {
      if (APP.drill && !APP.drill.running) { APP.drill.micOn = !APP.drill.micOn; render(true); }
    }
    else if (action === 'drill-bpm-up' || action === 'drill-bpm-down') {
      if (APP.drill) {
        APP.drill.bpm = Math.max(40, Math.min(160, APP.drill.bpm + (action === 'drill-bpm-up' ? 4 : -4)));
        if (APP.drill.running) { stopDrill(); startDrill(); }
        updateDrillUI();
      }
    }
    else if (action === 'drill-stage') {
      if (APP.drill) {
        stopDrill();
        APP.drill.stage = Number(target.getAttribute('data-stage')) || 0;
        APP.drill.ran = false;
        render(true);
      }
    }
    else if (action === 'drill-done') {
      if (APP.drill) {
        var doneDrill = APP.drill.id;
        stopDrill();
        if (!APP.drill.verified) Progress.markDrill(doneDrill, 'self');
        APP.screen = 'drill-list';
        render();
      }
    }
    else if (action === 'ready-done') {
      if (Progress.markReadySeen()) {
        Progress.addXp(10);
        showToast(readyText(READY_UI.xpAward));
      }
      goMap();
    }
    else if (action === 'start-learning') {
      Progress.markFirstSoundSeen();
      if (!Progress.hasSeenTour()) { APP.tourSlide = 0; APP.screen = 'tour'; render(); }
      else goMap();
    }
    else if (action === 'hear-open') Audio.play(CURRICULUM.tuningFreqs[Number(target.getAttribute('data-string'))]);
    else if (action === 'hear-strum') Audio.strum(CURRICULUM.tuningFreqs, { down: true });
    else if (action === 'open-settings') { APP.screen = 'settings'; render(); }
    else if (action === 'close-settings') goMap();
    else if (action === 'save-settings-name') {
      var nameInput = document.getElementById('settings-name-input');
      if (nameInput) {
        setStudentName(nameInput.value);
        render(true);
        showToast(t('Name saved.'));
      }
    }
    else if (action === 'name-toggle-language') {
      var currentLang = (typeof window.getLang === 'function') ? window.getLang() : 'en';
      if (typeof window.setLang === 'function') window.setLang(currentLang === 'en' ? 'pt' : currentLang === 'pt' ? 'fr' : 'en');
      var oldOverlay = document.querySelector('.name-overlay');
      if (oldOverlay && oldOverlay.parentNode) oldOverlay.parentNode.removeChild(oldOverlay);
      showNamePrompt();
    }
    else if (action === 'set-lang') { if (typeof window.setLang === 'function') window.setLang(target.getAttribute('data-lang')); render(); }
    else if (action === 'toggle-theme') { setTheme(getSavedTheme() === 'dark' ? 'light' : 'dark'); render(true); }
    else if (action === 'install-app') {
      if (installPrompt) {
        installPrompt.prompt();
        installPrompt = null;
        render(true);
      }
    }
    else if (action === 'reset-progress') { if (window.confirm(t('Reset all progress?'))) { Progress.reset(); goMap(); } }
  });

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
    if (APP.screen === 'settings') render(true);
  });
  window.addEventListener('appinstalled', function () {
    installPrompt = null;
    if (APP.screen === 'settings') render(true);
  });

  applySavedTheme();

  var sessionStart = Date.now();
  function flushSession() {
    var seconds = Math.round((Date.now() - sessionStart) / 1000);
    if (seconds >= 2) Progress.addPracticeSeconds(seconds);
    sessionStart = Date.now();
  }
  window.addEventListener('pagehide', function () { flushSession(); stopPlayGate(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { flushSession(); stopPlayGate(); } });
  setInterval(flushSession, 60000);

  window.PreludioHooks = {
    onGameFinish: function (mode) {
      markPlanDone(function (item) { return item.kind === 'game' && item.ref === mode; });
      announceBadges(Progress.evaluateBadges());
    }
  };

  if (!getStudentName()) showNamePrompt();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();

  window.render = render;
  window.PreludioNav = {
    go: function (screen) {
      APP.screen = screen;
      render();
    }
  };
})();
