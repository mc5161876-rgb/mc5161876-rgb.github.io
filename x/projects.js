const projects = {
  yuba: {
    model: 'Astra 6',
    title: 'Yuba Golf Club',
    clips: [['3D flyover','../x/media/yuba.mp4','yuba','0:18']],
    detail: 'I used LiDAR elevation data and tree heights to model the fourth hole at Peach Tree. This flight follows the 440-yard par 4 from the black tees to the green. The app screens show how I use GPS to plan a shot and keep score.',
    shots: [['hole4','Planning a two-shot route on hole 4'],['hole7','Front, middle and back of the green on hole 7'],['hole18','Approach to the 18th green'],['score','Group scorecard with sample players'],['setup','Six ways to score a round']]
  },
  stockyard: {
    model: 'Opus 5.5',
    title: 'Stockyard',
    detail: 'I built Stockyard so I could write my own indicators and save the ones I use together. Bar replay lets me step through an old chart one candle at a time. These screenshots use sample prices.',
    shots: [['stock-full','Desktop chart with a watchlist'],['stock-cover','Candlesticks with two moving averages']],
    action: ['View releases','https://github.com/mc5161876-rgb/Stockyard-releases/releases/latest']
  },
  'fox-two': {
    model: 'Opus 5.6',
    group:'games', title:'Fox Two', summary:'Fly one of five fighter jets through the fjords. Dogfight friends or take on AI pilots.',
    platform:'Desktop browser', clips:[['Gameplay','../games/video/fox-two.mp4?v=2','flares','0:25']],
    detail:'Two solo shootdowns, one with the cannon and one with a missile. At 0:12 the F-22 drops flares, climbs, then rolls into a dive and pulls up just above the water. Steer with the mouse, hold W to accelerate and press X for flares.',
    shots:[['flares','F-22 releasing flares over the fjord'],['shootdown','Missile hit on an enemy jet'],['dive','Rolling into a dive toward the water'],['fox-two','Fighter jet banking over a fjord']],
    action:['Play Fox Two','../fox-two/']
  },
  stillwave: {
    model: 'Opus 5.6',
    group:'games', title:'Stillwave', summary:'Surf through a dragon’s jaws and race your ghost into a black hole.',
    platform:'Phone or desktop', clips:[['Trailer','../games/video/maw.mp4','maw','0:50'],['Gameplay','../games/video/stillwave.mp4','stillwave','0:34']],
    detail:'The trick is to carry speed from one ramp to the next. On Maw, the route takes you past a dragon and into a black hole. Race your best run in the browser.',
    shots:[['stillwave','The dragon on Maw'],['stillwave-space','Approaching the black hole']],
    action:['Play Stillwave','../stillwave/?map=maw']
  },
  afterlight: {
    model: 'Opus 5.6',
    group:'games', title:'Afterlight', summary:'Wake twelve creatures with pulses of light from a moth-shaped ship.',
    platform:'Desktop browser', clips:[['Gameplay','../games/video/afterlight.mp4','afterlight','0:22']],
    action:['Play Afterlight','../games/afterlight/'],
    detail:'Each creature you wake adds a voice to the music. Hold W to fly, steer with the mouse and click to send out light. Shift boosts and Space lifts the ship.',
    shots:[['afterlight','Flying beneath a ringed planet'],['beam','Following a beam of light']]
  },
  breakline: {
    model: 'Astra 6.3',
    group:'games', title:'Breakline', summary:'A first-person arena shooter with 15 maps and solo bot practice.',
    platform:'Desktop download', clips:[['Gameplay','../games/video/breakline.mp4?v=2','void-bloom','0:32']],
    detail:'See Void Bloom, Riptide and Sunvault II in three bot matches, with a closer look at the Undertow blades, Karambit and Shear between rounds.',
    shots:[
      ['void-bloom','Void Bloom on the Ember at sunset'],
      ['undertow','Inspecting the paired Undertow blades in Mercato'],
      ['riptide','Riptide on the Delta in Highline'],
      ['karambit','Karambit against the sunset on Solstice'],
      ['spillway','Facing a bot on Spillway with Sunvault II equipped'],
      ['shear','Shear blades in front of the Christmas tree']
    ],
    action:['Download Breakline','https://github.com/mc5161876-rgb/breakline/releases/latest']
  },
  tickerscope: {
    group:'more', title:'TickerScope', summary:'Company financials with plain-English explanations beside the numbers.',
    detail:'I kept opening extra tabs to look up terms in earnings reports. In TickerScope I can check revenue by segment, then click a metric to see what it means without leaving the report.',
    shots:[['../assets/tickerscope-segments.jpg','Revenue and other charts for Amazon'],['explainer','A definition of forward P/E']],
    action:['View source','https://github.com/mc5161876-rgb/tickerscope']
  },
};

const $ = selector => document.querySelector(selector);
const file = name => name.startsWith('../') ? name : '../x/media/' + name + '.webp';
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const modal = $('dialog');
const action = $('.details a');
const player = $('.stage video');
const library = document.body.classList.contains('library');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let current, slide, preview, previewVisible = false, paused = false;

function gameCard(key, game) {
  const featured = key === 'fox-two';
  const download = key === 'breakline';
  const [label, url, poster, duration] = game.clips[0];
  const card = document.createElement('article');
  card.className = 'card game' + (featured ? ' spotlight' : '');
  const cover = featured
    ? '<video loop muted playsinline preload="none" poster="' + file(poster) + '" src="' + url + '"></video>'
    : '<img alt="" loading="lazy" src="' + file(poster) + '">';
  card.innerHTML = `
    <a class="artwork" aria-haspopup="dialog" href="#${key}" aria-label="Watch ${game.title} ${label.toLowerCase()}">
      ${cover}
      <span class="watch">${icon('watch')}${label}<span>${duration}</span></span>
    </a>
    <div class="copy">
      ${featured ? '<div class="feature-label">'+icon('gamepad')+'Featured game</div>' : ''}
      <h2><a href="#${key}" aria-haspopup="dialog">${game.title}</a></h2>
      <p>${game.summary}</p>
      <div class="launch">
        <a class="pill" target="_blank" rel="noopener" href="${game.action[1]}" aria-label="${game.action[0]}">${icon(download?'download':'watch')}${download?'Download':featured?'Play Fox Two':'Play'}</a>
        <span>${game.platform}</span>
      </div>
    </div>`;
  if (featured) {
    preview = card.querySelector('video');
    const toggle = document.createElement('button');
    toggle.className = 'toggle';
    function status() {
      toggle.setAttribute('aria-label', preview.paused ? 'Play preview' : 'Pause preview');
      toggle.innerHTML = icon(preview.paused ? 'watch' : 'pause');
    }
    toggle.addEventListener('click', () => {
      paused = !preview.paused;
      if (paused) preview.pause();
      else preview.play().catch(() => card.querySelector('.artwork').click());
    });
    preview.onplay = preview.onpause = status;
    status();
    card.querySelector('.artwork').after(toggle);
  }
  return card;
}

for (const [key, project] of Object.entries(projects)) {
  if (project.group === 'games') {
    $('#games .cards').append(gameCard(key, project));
  } else if (project.group === 'more' && !library) {
    const card = document.createElement('a');
    card.setAttribute('aria-haspopup','dialog');
    card.href = '#' + key;
    card.className = 'card';
    card.innerHTML = '<div class="artwork"><img loading="lazy" alt=""></div><div class="copy"><h2></h2><p></p></div>';
    card.querySelector('img').src = file(project.shots[0][0]);
    card.querySelector('h2').textContent = project.title;
    card.querySelector('h2').insertAdjacentHTML('beforeend',icon('out'));
    card.querySelector('p').textContent = project.summary;
    $('#more .cards').append(card);
  }
}

function syncPreview() {
  if (!previewVisible || modal.open || document.hidden || paused) preview.pause();
  else if (!reduced.matches && !navigator.connection?.saveData) preview.play().catch(() => {});
}
new IntersectionObserver(([entry]) => {
  previewVisible = entry.intersectionRatio >= .35;
  syncPreview();
}, {threshold:[0,.35]}).observe(preview);
document.addEventListener('visibilitychange', syncPreview);
reduced.addEventListener('change', () => { if (reduced.matches) preview.pause(); else syncPreview() });

function select(group, apply) {
  const buttons = document.querySelectorAll('[data-' + group + ']');
  buttons.forEach(button => button.addEventListener('click', () => {
    buttons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    apply(button.dataset[group]);
  }));
}
select('filter', filter => { $('#games').hidden = filter === 'apps' });
select('layout', layout => $('#work').classList.toggle('compact', layout === 'list'));

function showSlide(n) {
  const {shots} = current;
  slide = (n + shots.length) % shots.length;
  const [src, description] = shots[slide];
  $('#full').href = file(src);
  $('#full img').src = file(src);
  $('#full img').alt = description;
  $('.pager span').textContent = (slide+1) + ' / ' + shots.length;
}
function unload() {
  player.pause();
  player.removeAttribute('src');
  player.load();
}
function showMedia(index) {
  const clip = current.clips?.[index];
  [...$('.choices').children].forEach((button,i) => button.setAttribute('aria-pressed',String(i===index)));
  player.hidden = !clip;
  $('#full').hidden = Boolean(clip);
  $('.pager').hidden = Boolean(clip) || current.shots.length < 2;
  $('.stage').classList.toggle('portrait',!clip && current === projects.yuba);
  if (clip) {
    player.setAttribute('aria-label',current.title + ' ' + clip[0]);
    player.poster = file(clip[2]);
    player.src = clip[1];
    player.play().catch(() => {}); // Manual controls remain available if autoplay is blocked.
  } else {
    unload();
    showSlide(0);
  }
}
function syncProject() {
  const key = location.hash.slice(1);
  if (!Object.hasOwn(projects,key) || (library && projects[key].group !== 'games')) {
    if (modal.open) {
      unload();
      modal.close();
      syncPreview();
    }
    return;
  }
  current = projects[key];
  $('#project-title').textContent = current.title;
  $('.details p').textContent = current.detail;
  $('.credit').hidden = !current.model;
  $('.credit strong').textContent = current.model ?? '';
  action.hidden = !current.action;
  if (current.action) {
    action.href = current.action[1];
    action.textContent = current.action[0];
    action.insertAdjacentHTML('beforeend',icon('out'));
  }
  const choices = $('.choices');
  choices.hidden = !current.clips;
  choices.replaceChildren();
  if (current.clips) {
    const labels = current.clips.map(c => c[0]).concat(current === projects.yuba ? 'App screens' : 'Screenshots');
    labels.forEach((label,index) => {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = () => showMedia(index);
      choices.append(button);
    });
  }
  preview.pause();
  modal.showModal();
  modal.scrollTop = 0;
  player.muted = true;
  showMedia(0);
}
function dismiss() {
  if (history.state?.project) history.back();
  else {
    history.replaceState(null,'',location.pathname + location.search);
    syncProject();
  }
}
document.querySelectorAll('a[aria-haspopup="dialog"]').forEach(link => link.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.pushState({project:true},'',link.hash);
  syncProject();
}));
$('.close').onclick = dismiss;
modal.addEventListener('cancel',event => {event.preventDefault();dismiss()});
modal.addEventListener('click',event => {
  if (event.target !== modal) return;
  const r = modal.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dismiss();
});
$('.prev').onclick = () => showSlide(slide-1);
$('.next').onclick = () => showSlide(slide+1);
modal.addEventListener('keydown',event => {
  if (!player.hidden) return;
  if (event.key === 'ArrowLeft') showSlide(slide-1);
  if (event.key === 'ArrowRight') showSlide(slide+1);
});
window.addEventListener('popstate',syncProject);
syncProject();

// Keep vertical scrolling and pinch zoom native when browsing on a phone.
let start;
const gallery = $('#full');
gallery.addEventListener('touchstart', e => {
  start = e.touches.length === 1 ? e.touches[0] : null;
}, {passive:true});
gallery.addEventListener('touchend', e => {
  if (!start || current.shots.length < 2) return;
  const dx = e.changedTouches[0].clientX - start.clientX;
  const dy = e.changedTouches[0].clientY - start.clientY;
  start = null;
  if (Math.abs(dx) > Math.max(48,Math.abs(dy)*1.6)) {
    e.preventDefault();
    showSlide(slide + (dx < 0 ? 1 : -1));
  }
}, {passive:false});
