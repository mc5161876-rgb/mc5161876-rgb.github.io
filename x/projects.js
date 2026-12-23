const projects = {
  yuba: {
    title: 'Yuba Golf Club',
    detail: 'I wanted to know how far I was from the green on a course I play in Northern California. That yardage book grew into a club app. You can plan a layup, keep score for your foursome and finish the round even if you lose signal.',
    shots: [['hole4','Planning a two-shot route on hole 4'],['hole7','Front, middle and back of the green on hole 7'],['hole18','Approach to the 18th green'],['score','Group scorecard with sample players'],['setup','Six ways to score a round']]
  },
  stockyard: {
    title: 'Stockyard',
    detail: 'I built Stockyard so I could write my own indicators and save the ones I use together. Bar replay lets me step through an old chart one candle at a time. These screenshots use sample prices.',
    shots: [['stock-full','Desktop chart with a watchlist'],['stock-cover','Candlesticks with two moving averages']],
    action: ['View releases','https://github.com/mc5161876-rgb/Stockyard-releases/releases/latest']
  },
  'fox-two': {
    group:'games', title:'Fox Two', summary:'Jet dogfights over mountain fjords.',
    detail:'Pick one of five jets and fly against friends or AI pilots. Get a missile lock, drop flares and use the mountains for cover.',
    shots:[['fox-two','Fighter jet banking over a fjord']],
    action:['Play Fox Two','../fox-two/']
  },
  stillwave: {
    group:'games', title:'Stillwave', summary:'A first-person surf race against your ghost.',
    detail:'The trick is to carry speed from one ramp to the next. On Maw, the route takes you past a dragon and into a black hole. Race your best run in the browser.',
    shots:[['stillwave','The dragon on Maw'],['stillwave-space','Approaching the black hole']],
    action:['Play Stillwave','../stillwave/?map=maw']
  },
  breakline: {
    group:'games', title:'Breakline', summary:'A first-person arena shooter with 15 maps.',
    detail:'I made Breakline for quick matches with friends. Pick a kit, practice against bots or play modes like Gun Game and Capture the Flag. The desktop builds are available on GitHub.',
    shots:[['breakline','A firefight in Breakline'],['breakline-fps','First-person view in Mercato']],
    action:['View downloads','https://github.com/mc5161876-rgb/breakline/releases/latest']
  },
  afterlight: {
    group:'games', title:'Afterlight', summary:'Fly a moth-shaped ship on an alien planet.',
    detail:'In this flight prototype, you send pulses of light across the landscape to wake twelve creatures. Each one adds a voice to the music.',
    shots:[['afterlight','Flying beneath a ringed planet'],['beam','Following a beam of light']]
  },
  'puffin-post': {
    group:'games', title:'Puffin Post', summary:'A one-button delivery run along the coast.',
    detail:'Tap to flap, slip between sea cliffs and catch the letters. I built the whole game in a single HTML file so it can run offline.',
    shots:[['puffin-flight','Flying between cliffs'],['puffin-post','Puffin Post title screen']]
  },
  'pond-dash': {
    group:'games', title:'Pond Dash', summary:'Dodge traffic and hop across moving logs.',
    detail:'A little pixel-art crossing game. The road tests your timing, then the river makes you ride the logs sideways to line up the next jump.',
    shots:[['pond-dash','Crossing the highway'],['pond-leap','The river crossing']]
  },
  tickerscope: {
    group:'more', title:'TickerScope', summary:'Company financials with plain-English explanations beside the numbers.',
    detail:'I kept opening extra tabs to look up terms in earnings reports. In TickerScope I can check revenue by segment, then click a metric to see what it means without leaving the report.',
    shots:[['../assets/tickerscope-segments.jpg','Revenue and other charts for Amazon'],['explainer','A definition of forward P/E']],
    action:['View source','https://github.com/mc5161876-rgb/tickerscope']
  },
  reports: {
    group:'more', title:'Jobsite reports', summary:'An AI workflow that turns handwritten field notes into a daily report.',
    detail:'After a day on site, I gave an AI agent my notes and photos. I checked the draft against the originals before signing. In the sample, a missing detail changes the length of a rain delay.',
    shots:[['../assets/report.webp','Illustration of a notebook, hard hat and plans']],
    action:['Try the sample','../#daily-reports']
  }
};

const $ = selector => document.querySelector(selector);
const file = name => name.startsWith('../') ? name : 'media/' + name + '.webp';
const arrow = '<svg aria-hidden="true"><use href="#out"/></svg>';
for (const [key, project] of Object.entries(projects)) {
  if (!project.group) continue;
  const card = document.createElement('a');
  card.setAttribute('aria-haspopup','dialog');
  card.href = '#' + key;
  card.className = 'card';
  card.innerHTML = '<div class="artwork"><img loading="lazy" alt=""></div><div class="copy"><h2></h2><p></p></div>';
  card.querySelector('img').src = file(project.shots[0][0]);
  card.querySelector('h2').textContent = project.title;
  card.querySelector('h2').insertAdjacentHTML('beforeend',arrow);
  card.querySelector('p').textContent = project.summary;
  $('#' + project.group + ' .cards').append(card);
}

function select(group, apply) {
  const buttons = document.querySelectorAll('[data-' + group + ']');
  buttons.forEach(button => button.addEventListener('click', () => {
    buttons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    apply(button.dataset[group]);
  }));
}
select('filter', filter => {
  document.querySelectorAll('.apps').forEach(section => section.hidden = filter === 'games');
  $('#games').hidden = filter === 'apps';
  $('#work').classList.toggle('games-only',filter === 'games');
});
select('layout', layout => $('#work').classList.toggle('compact', layout === 'list'));

const modal = $('dialog');
const action = $('.details a');
let current, slide;
function showSlide(n) {
  const {shots} = current;
  slide = (n + shots.length) % shots.length;
  const [src, description] = shots[slide];
  $('#full').href = file(src);
  $('#full img').src = file(src);
  $('#full img').alt = description;
  $('.pager span').textContent = (slide+1) + ' / ' + shots.length;
}
function syncProject() {
  const key = location.hash.slice(1);
  if (!Object.hasOwn(projects, key)) {
    if (modal.open) modal.close();
    return;
  }
  current = projects[key];
  $('#project-title').textContent = current.title;
  $('.stage').classList.toggle('portrait',key === 'yuba');
  $('.details p').textContent = current.detail;
  $('.pager').hidden = current.shots.length < 2;
  action.hidden = !current.action;
  if (current.action) {
    action.href = current.action[1];
    action.textContent = current.action[0];
    action.insertAdjacentHTML('beforeend',arrow);
  }
  showSlide(0);
  modal.showModal();
  modal.scrollTop = 0;
}
function dismiss() {
  if (history.state?.project) history.back();
  else {
    history.replaceState(null,'',location.pathname + location.search);
    modal.close();
  }
}
document.querySelectorAll('.card').forEach(card => card.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.pushState({project:true},'',card.hash);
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
  if (event.key === 'ArrowLeft') showSlide(slide-1);
  if (event.key === 'ArrowRight') showSlide(slide+1);
});
window.addEventListener('popstate',syncProject);
syncProject();

// Keep vertical scrolling and pinch zoom native when browsing on a phone.
let start;
const stage = $('.stage');
stage.addEventListener('touchstart', e => {
  start = e.touches.length === 1 ? e.touches[0] : null;
}, {passive:true});
stage.addEventListener('touchend', e => {
  if (!start || current.shots.length < 2) return;
  const dx = e.changedTouches[0].clientX - start.clientX;
  const dy = e.changedTouches[0].clientY - start.clientY;
  start = null;
  if (Math.abs(dx) > Math.max(48,Math.abs(dy)*1.6)) {
    e.preventDefault();
    showSlide(slide + (dx < 0 ? 1 : -1));
  }
}, {passive:false});
