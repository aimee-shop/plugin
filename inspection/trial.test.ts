import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { Inspection } from './trial.ts';

const base = '<base href="http://127.0.0.1/"/>';
const header = base + '<header data-aimee-block-id="nav" data-aimee-block-type="navigation"><a href="/shop">Shop</a></header>';
const scope = {region:'header', widths:[390]};
async function pages(t: TestContext, left = header, right = left) {
  const browser = await chromium.launch();
  const trial = new Inspection();
  t.after(async () => { trial.release(); await browser.close(); });
  const context = await browser.newContext({serviceWorkers:'block'});
  const [reference,target] = await Promise.all([left,right].map(async html => {
    const page = await context.newPage();
    await page.setContent(html);
    return {page,revision:'1',environment:'local'};
  }));
  return {trial,reference,target};
}

test('[PBT-11] selects two local pages and reports actual samples without script output',async t => {
  const {trial,reference,target} = await pages(t);
  const report = await trial.compare(reference,target,{region:'header',minWidths:[1100.5,1200,1200]});
  assert.deepEqual(report.widths.reference,[390,1100,1101,1199,1200,1440]);
  assert.deepEqual(report.widths.target,report.widths.reference);
  assert.deepEqual(report.loads,{reference:0,target:0});
  assert.deepEqual(report.lines,['1 matched @all']);
  assert.equal(report.incomplete,false);
  assert.equal(target.page.viewportSize()?.width,1280);
  assert.doesNotMatch(JSON.stringify(report),/script|function|=>|aimeeBlocksInspect|<header/);
  await assert.rejects(trial.compare(reference,reference,scope),/different pages/);
  await target.page.goto('data:text/html,private');
  await assert.rejects(trial.compare(reference,target,scope),/local pages/);
});

test('[PBT-12] identifies the winning declaration and reports unreadable styles without a guess',async t => {
  const {trial,reference,target} = await pages(t,header,header + '<style data-aimee-block-css="nav">@layer aimee-block-css {header a {font-size:19px}}</style>');
  const {handle} = await trial.compare(reference,target,scope);
  const change = trial.detail(handle,'link1','font-size','390');
  assert(change && 'owner' in change);
  assert.equal(change.owner?.origin,'block_css');
  assert.equal(change.owner.blocks,1);
  assert.equal(change.to,'19px');
  assert.deepEqual(trial.detail(handle,'link1','color','390'),{
    element:'link1',property:'color',from:'rgb(0, 0, 238)',to:'rgb(0, 0, 238)',status:'match',
  });
  await target.page.route('http://127.0.0.1:4199/**', route => route.fulfill({contentType:'text/css',body:'a {color:red}'}));
  await target.page.addStyleTag({url:'http://127.0.0.1:4199/style.css?signature=PRIVATE'});
  const report = await trial.compare(reference,target,scope);
  const color = trial.detail(report.handle,'link1','color','390');
  assert(color && 'owner' in color);
  assert.equal(color.owner?.origin,'unknown');
  assert.equal(color.owner.unreadable,1);
  assert.equal(report.incomplete,true);
  assert.doesNotMatch(JSON.stringify([report,color]),/PRIVATE/);
});

test('[PBT-24] unreadable font sheets and imports preserve store and block winners at 1280', async t => {
  const {trial,reference,target} = await pages(t);
  await target.page.route('https://*.typekit.net/**', route => route.fulfill({
    contentType:'text/css', body:'@font-face{font-family:Fixture;src:local(Fixture)}',
  }));
  await target.page.setContent(header + `<link rel="stylesheet" href="https://use.typekit.net/fixture.css?key=PRIVATE">
    <style>@import url("https://p.typekit.net/p.css?query=PRIVATE");
      @layer aimee-store {a{color:red;font-family:monospace}}
      @layer aimee-block-css {a{font-size:23px}}
    </style>`);
  const report = await trial.compare(reference,target,{region:'header',widths:[1280]});
  for (const [property,origin] of [['color','store_stylesheet'],['font-size','block_css']]) {
    const change = trial.detail(report.handle,'link1',property,'1280');
    assert(change && 'owner' in change && change.owner);
    assert.equal(change.owner.origin,origin);
    assert.equal(change.owner.declaration?.selector,'a');
    assert.deepEqual(change.owner.unreadableHosts,['use.typekit.net','p.typekit.net']);
    assert.equal(change.owner.unreadable,2);
    assert(!change.owner.uncertain);
    assert.doesNotMatch(JSON.stringify(change),/PRIVATE|fixture\.css|p\.css/);
  }
  assert.equal(report.incomplete,false);
  assert.match(report.lines.join(' '),/1 matched/);
  assert.doesNotMatch(JSON.stringify(report),/unchecked unreadable|PRIVATE/);
  const single = await trial.compare(reference,target,{region:'header a',widths:[1280]});
  assert.match(single.lines.join(' '),/region matched, no matching descendants/);
  assert.doesNotMatch(single.lines.join(' '),/unchecked unreadable|0 matched/);
});

test('[PBT-24] never names print or inactive mobile rules as desktop winners alongside a font kit', async t => {
  const {trial,reference,target} = await pages(t);
  await target.page.route('https://use.typekit.net/**', route => route.fulfill({
    contentType:'text/css', body:'@font-face{font-family:Fixture;src:local(Fixture)}',
  }));
  await target.page.setContent(header + `<link rel="stylesheet" href="https://use.typekit.net/fixture.css">
    <style>@layer aimee-store {a{color:red;font-size:23px;letter-spacing:2px}}</style>
    <style media="print">a{color:blue}</style>
    <style media="(max-width:500px)">a{font-size:18px}</style>`);
  const report = await trial.compare(reference,target,{region:'header',widths:[390,1280]});
  const owner = (property:string, sample:string) => {
    const change = trial.detail(report.handle,'link1',property,sample);
    assert(change && 'owner' in change && change.owner);
    return change.owner;
  };
  assert.equal(owner('color','1280').computed,'rgb(255, 0, 0)');
  assert.equal(owner('font-size','1280').computed,'23px');
  for (const property of ['color','font-size']) {
    assert(owner(property,'1280').unsupported);
    assert(!owner(property,'1280').declaration);
  }
  assert.equal(owner('font-size','390').declaration?.value,'18px');
  assert.equal(owner('letter-spacing','1280').origin,'store_stylesheet');
  assert(report.incomplete);
});

test('[PBT-24] names readable candidates when an opaque sheet could compete and protects inline important', async t => {
  const {trial,reference,target} = await pages(t);
  await target.page.route('https://assets.example.org/**', route => route.fulfill({
    contentType:'text/css', body:'a {color:blue; font-size:24px !important}',
  }));
  await target.page.setContent(header.replace('<a ', '<a style="font-size:21px !important" ') +
    '<style>@layer aimee-store {a{color:red}}</style><link rel="stylesheet" href="https://assets.example.org/PRIVATE">');
  const report = await trial.compare(reference,target,scope);
  const color = trial.detail(report.handle,'link1','color','390');
  assert(color && 'owner' in color && color.owner);
  assert.equal(color.owner.origin,'store_stylesheet');
  assert.equal(color.owner.declaration?.value,'red');
  assert.equal(color.owner.computed,'rgb(0, 0, 255)');
  assert(color.owner.uncertain);
  assert.deepEqual(color.owner.unreadableHosts,['assets.example.org']);
  const size = trial.detail(report.handle,'link1','font-size','390');
  assert(size && 'owner' in size && size.owner);
  assert.equal(size.owner.origin,'style_field');
  assert(!size.owner.uncertain);
  assert(report.incomplete);
  assert.match(report.lines.join(' '),/store_stylesheet \(uncertain\)/);
  assert.doesNotMatch(JSON.stringify([report,color,size]),/PRIVATE/);
});

test('[PBT-12] flags duplicate matches, node and output limits',async t => {
  const html = '<header>' + '<button>Menu</button>'.repeat(26) + '</header>';
  const {trial,reference,target} = await pages(t,html);
  const report = await trial.compare(reference,target,scope);
  assert.match(report.lines.join(' '),/ambiguous/);
  assert.match(report.lines.join(' '),/25-node limit/);
  assert.equal(report.incomplete,true);
  assert.equal(trial.detail(report.handle,'button25','ambiguous','390'),undefined);
  await target.page.setContent('<header>' + '<a href="/a">New</a>'.repeat(26) + '</header>');
  const noisy = await trial.compare(reference,target,scope);
  assert.equal(noisy.truncated,true);
  assert(Buffer.byteLength(JSON.stringify(noisy)) < 2048);
});

test('[PBT-13] reuses the reference, refreshes stale evidence and releases private data on failure or completion',async t => {
  const privatePage = base + '<input type=password value="PASSWORD"><header><a href="/private?signature=SIGNED&preview=TOKEN">PRIVATE</a></header>';
  const {trial,reference,target} = await pages(t,privatePage,privatePage + '<style>a{color:red}</style>');
  await target.page.evaluate(() => window.name = 'SIGNIN');
  const original = await trial.compare(reference,target,scope);
  const {handle} = original;
  const evidence = trial.detail(handle,'link1','color','390');
  assert.doesNotMatch(JSON.stringify([trial,original,evidence]),/SIGNED|TOKEN|PRIVATE|PASSWORD|SIGNIN|private\?/);
  await target.page.setContent(privatePage);
  const before = reference.page.evaluate;
  reference.page.evaluate = () => { throw new Error('unexpected reference read'); };
  const draft = await trial.verify(handle,{...target,revision:'2'});
  reference.page.evaluate = before;
  assert('referenceReads' in draft);
  assert.equal(draft.referenceReads,0);
  assert.deepEqual(draft.lines,['1 matched @all']);
  await reference.page.setContent(privatePage + '<style>a{color:green}</style>');
  const updated = await trial.verify(handle,target,{...reference,revision:'2'});
  assert('referenceReads' in updated && updated.referenceReads === 1);
  assert.match(updated.lines.join(' '),/color/);
  const changed = await trial.verify(handle,target,reference,{...scope,widths:[600]});
  assert('referenceReads' in changed && changed.referenceReads === 1);
  trial.release();
  assert.deepEqual(trial.detail(handle,'link1','color','600'),{recapture:'600'});
  assert.deepEqual(await trial.verify(handle,target),{recapture:'all reference samples'});
  const next = await trial.compare(reference,target,scope);
  await target.page.setContent('<p>PRIVATE</p>');
  await assert.rejects(trial.verify(next.handle,target),/^Error: Local capture failed. Recapture both pages.$/);
  assert.deepEqual(trial.detail(next.handle,'link1','color','390'),{recapture:'390'});
  assert.equal(target.page.viewportSize()?.width,1280);
});

test('[PBT-14] finds the narrow font rule and missing drawer on both sides of the threshold',async t => {
  const common = base + '<style>@media(min-width:1101px){button{display:none}}</style>' +
    '<header><button>Drawer</button><a href="/shop">Shop</a></header>';
  const {trial,reference,target} = await pages(t,common,common +
    '<style>@media(min-width:1101px) and (max-width:1199px){a{font-size:15px}} @media(width:1100px){button{display:none}}</style>');
  const report = await trial.compare(reference,target,{region:'header',widths:[390,1142,1440,1920],minWidths:[1101,1200]});
  t.diagnostic(JSON.stringify({widths:report.widths,loads:report.loads}));
  assert(Buffer.byteLength(JSON.stringify(report)) < 2048);
  assert.match(report.lines.join(' '),/link2 font-size 16px -> 15px .*1101,1142,1199/);
  assert.match(report.lines.join(' '),/button1 visible true -> false storefront_unlayered @1100/);
  assert.equal(report.samples.length,8);
});

test('[PBT-14] detects lost links, hover, dropdown and keyboard failures and restores state',async t => {
  const menu = base + '<header><button type="button" aria-controls="panel" aria-expanded="false">Menu</button>' +
    '<div hidden id="panel"><a href="/shop">Shop</a></div></header>' +
    '<script>const button=document.querySelector("button");function toggle(){panel.hidden=!panel.hidden;' +
    'button.setAttribute("aria-expanded",String(!panel.hidden))}button.onclick=toggle;</script>';
  const {trial,reference,target} = await pages(t,menu + '<style>button:hover{color:red}</style>',menu.replace('href="/shop"','').replace('button.onclick=toggle',''));
  const opts = {...scope,trigger:1,states:['hover','click','keyboard'] as const};
  const report = await trial.compare(reference,target,{...opts,states:[...opts.states]});
  assert.match(report.lines.join(' '),/button1 color .*390\/hover/);
  assert.match(report.lines.join(' '),/button1 open true -> false @390\/click,390\/keyboard/);
  assert.deepEqual(trial.detail(report.handle,'link2','link','390'),{element:'link2',property:'link',from:true,to:false,owner:undefined,status:'different'});
  assert.match(report.lines.join(' '),/link2 link true -> false/);
  assert.equal(await reference.page.getByRole('button').getAttribute('aria-expanded'),'false');
  await target.page.goto('about:blank');
  await target.page.setContent(menu.replace('button.onclick=toggle','button.onclick=e=>{if(e.detail)toggle()}'));
  const keyboard = await trial.compare(reference,target,{...scope,trigger:1,states:['click','keyboard']});
  assert.match(keyboard.lines.join(' '),/button1 open true -> false @390\/keyboard/);
});

test('[PBT-14] permits different copy and extra controls but catches collision, wrapping and overflow',async t => {
  const html = '<style>header{display:flex;height:40px}a{width:100px}</style>' + header;
  const right = html.replace('Shop','Browse').replace('</header>','<button>Search</button></header>');
  const {trial,reference,target} = await pages(t,html,right);
  const opts = {...scope,targetOnly:[2],renamed:[[1,1] as [number,number]]};
  const correct = await trial.compare(reference,target,opts);
  assert.deepEqual(correct.lines,['1 matched, intentional target-button2 @all']);
  await target.page.setContent(right.replace('Browse','Browse by category') +
    '<style>a{width:55px}button{position:absolute;left:20px;width:500px}</style>');
  const report = await trial.compare(reference,target,opts);
  assert.match(report.lines.join(' '),/link1 wrapped false -> true/);
  assert.match(report.lines.join(' '),/target-button2 collision/);
  assert.match(report.lines.join(' '),/target-button2 overflow/);
});

test('[PBT-14] waits for a late font and separates load-only behavior from resize',async t => {
  const {trial,reference,target} = await pages(t);
  for (const side of [reference,target]) {
    const html = header + (side === target ? `<script>
      if(innerWidth===600) document.querySelector('header').style.paddingLeft='40px';
      onresize=()=>requestAnimationFrame(()=>requestAnimationFrame(async()=>{
        await document.fonts.ready; document.querySelector('a').style.font='20px monospace';
      }));
    </script>` : '');
    await side.page.route('http://127.0.0.1:4188/**',route => route.fulfill({contentType:'text/html',body:html}));
    await side.page.goto('http://127.0.0.1:4188/');
  }
  const report = await trial.compare(reference,target,{...scope,reloadAt:600});
  assert.deepEqual(report.loads,{reference:2,target:2});
  assert.deepEqual(report.samples,['390','600','600/load']);
  assert.match(report.lines.join(' '),/font-size 16px -> 20px .*390/);
  assert.match(report.lines.join(' '),/font-family withheld -> withheld/);
  assert.match(report.lines.join(' '),/padding-left 0px -> 40px .*@600\/load/);
  assert.equal(await target.page.locator('header').evaluate(el => el.style.paddingLeft),'');
});

test('[PBT-13] invalidates navigation, environment and interaction changes and keeps handles session-local',async t => {
  const {trial,reference,target} = await pages(t);
  const {handle} = await trial.compare(reference,target,scope);
  assert.deepEqual(new Inspection().detail(handle,'link1','color','390'),{recapture:'390'});
  await reference.page.goto('about:blank');
  assert.deepEqual(trial.detail(handle,'link1','color','390'),{recapture:'390'});
  await reference.page.setContent(header);
  const refreshed = await trial.verify(handle,target);
  assert('referenceReads' in refreshed && refreshed.referenceReads === 1);
  const newEnv = {...reference,environment:'new'};
  const changed = await trial.verify(handle,target,newEnv);
  assert('referenceReads' in changed && changed.referenceReads === 1);
  const hover = await trial.verify(handle,target,newEnv,{...scope,states:['hover'],trigger:1});
  assert('referenceReads' in hover && hover.referenceReads === 2 && hover.incomplete);
  assert.match(hover.lines.join(' '),/disclosure unavailable/);
  await target.page.close();
  assert.deepEqual(trial.detail(handle,'link1','color','390'),{recapture:'390'});
});

test('[PBT-16] reports hero type, hidden form labels, grid spacing, body color and button type at the affected width',async t => {
  const html = `<style>
    h1 {font-size:32px} p {color:black} button {font-size:14px}
    .products {display:grid;grid-template-columns:1fr 1fr;gap:8px}
  </style><main><section><h1>Spring</h1><p>New arrivals</p></section>
    <div class="products"><article>One</article><article>Two</article></div>
    <form><label for="email">Email</label><input id="email" value="PRIVATE"><button>Subscribe</button></form>
  </main>`;
  const {trial,reference,target} = await pages(t,html,html + `<style>
    @media(max-width:500px) {
      h1 {font-size:24px} label {display:none} .products {gap:16px} p {color:red} button {font-size:18px}
    }
  </style>`);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,900]});
  const lines = report.lines.join('\n');
  assert.match(lines,/heading3 font-size 32px -> 24px .*@390$/m);
  assert.match(lines,/label9 visible true -> false storefront_unlayered @390$/m);
  assert.match(lines,/container5 column-gap 8px -> 16px .*@390$/m);
  assert.match(lines,/paragraph4 color rgb\(0, 0, 0\) -> rgb\(255, 0, 0\) .*@390$/m);
  assert.match(lines,/button1 font-size 14px -> 18px .*@390$/m);
  const heading = trial.detail(report.handle,'heading3','font-size','390');
  assert(heading && 'owner' in heading && heading.owner?.origin === 'storefront_unlayered');
  assert.deepEqual(trial.detail(report.handle,'label9','visible','900'),{
    element:'label9',property:'visible',from:true,to:true,status:'match',
  });
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE|Email|Subscribe|Spring/);
});

test('[PBT-16] groups repeated text changes and keeps the exception individually addressable',async t => {
  const html = '<style>p{color:black}</style><section>' + '<p>Same</p>'.repeat(5) + '</section>';
  const {trial,reference,target} = await pages(t,html,html + '<style>p{color:blue}p:nth-child(3){color:red}</style>');
  const report = await trial.compare(reference,target,{...scope,region:'section'});
  assert.equal(report.incomplete,false);
  assert.equal(report.lines.filter(line => line.includes(' color ')).length,2);
  assert.match(report.lines.join('\n'),/paragraph1,2,4,5 color .*rgb\(0, 0, 255\)/);
  assert.match(report.lines.join('\n'),/paragraph3 color .*rgb\(255, 0, 0\)/);
  const detail = trial.detail(report.handle,'paragraph4','color','390');
  assert(detail && 'to' in detail && detail.to === 'rgb(0, 0, 255)');
});

test('[PBT-16] measures columns, alignment, image ratio, input spacing, overflow and text wrapping',async t => {
  const html = `<style>
    section {display:grid;grid-template-columns:[PRIVATE] 120px 120px;align-items:start}
    img {width:60px;height:30px} input {width:60px;margin:0} p {width:180px}
  </style><section><img alt="Sample"><div><input><p>Some sample text</p></div></section>`;
  const {trial,reference,target} = await pages(t,html,html + `<style>
    section {grid-template-columns:100px 100px;align-items:center}
    img {height:60px} input {margin-left:10px;width:500px} p {width:55px}
  </style>`);
  const {handle} = await trial.compare(reference,target,{...scope,region:'section'});
  for (const [element,property,from,to] of [
    ['region0','grid-template-columns','120px 120px','100px 100px'],
    ['region0','align-items','start','center'], ['image1','rendered-ratio',2,1],
    ['input3','margin-left','0px','10px'], ['input3','overflow',false,true],
    ['paragraph4','wrapped',false,true],
  ] as const) {
    const detail = trial.detail(handle,element,property,'390');
    assert(detail && 'from' in detail,element + ' ' + property);
    assert.equal(detail.from,from);
    assert.equal(detail.to,to);
  }
});

test('[PBT-16] reports positional exceptions for duplicate buttons while retaining the ambiguity warning',async t => {
  const html = '<section>' + '<button>Buy</button>'.repeat(4) + '</section>';
  const {trial,reference,target} = await pages(t,html,html + '<style>button:last-child{font-size:21px}</style>');
  const report = await trial.compare(reference,target,{...scope,region:'section'});
  assert.equal(report.incomplete,true);
  assert.match(report.lines.join(' '),/button1,2,3,4 ambiguous/);
  assert.match(report.lines.join(' '),/button4 font-size .* -> 21px/);
});

test('[PBT-16] flags incomplete coverage for large groups even with distinct controls',async t => {
  const html = '<section>' + Array.from({length:30},(_,i) => '<button>Item ' + i + '</button>').join('') + '</section>';
  const {trial,reference,target} = await pages(t,html);
  const report = await trial.compare(reference,target,{...scope,region:'section'});
  assert.equal(report.incomplete,true);
  assert.match(report.lines.join(' '),/unchecked 25-node limit/);
  assert(Buffer.byteLength(JSON.stringify(report)) < 2048);
});

test('[PBT-12] samples beyond repeated links and preserves disclosure, intent and style ordinals',async t => {
  const links = Array.from({length:32},(_,i) => '<a href="/item">Item ' + i + '</a>');
  links.splice(23,0,'<button type="button" aria-controls="panel" aria-expanded="false" ' +
    'onclick="panel.hidden=!panel.hidden;this.setAttribute(\'aria-expanded\',String(!panel.hidden))">More</button>');
  const html = base + '<section>' + links.join(' ') +
    '<div hidden id="panel">Details</div><form><label>Email</label><input><button>Join</button></form></section>';
  const right = html.replace('Join','Submit') + '<style>label{color:red}form button{font-size:22px}</style>';
  const {trial,reference,target} = await pages(t,html,right);
  const report = await trial.compare(reference,target,{region:'section',trigger:24,states:['click'],renamed:[[34,34]]});
  assert.equal(report.incomplete,true);
  assert.match(report.lines.join(' '),/24 matched .*@all/);
  assert.match(report.lines.join(' '),/unchecked 25-node limit/);
  assert.doesNotMatch(report.lines.join(' '),/invalid intentional pair|unmatched|disclosure unavailable/);
  for (const width of ['390','1440']) {
    for (const element of ['form36','label37','input38']) {
      const visible = trial.detail(report.handle,element,'visible',width);
      assert(visible && 'to' in visible && visible.to === true,element);
    }
    for (const state of ['', '/click']) {
      const open = trial.detail(report.handle,'button24','open',width + state);
      assert(open && 'to' in open && open.from === !!state && open.to === !!state);
    }
    const label = trial.detail(report.handle,'label37','color',width);
    assert(label && 'owner' in label && label.owner?.origin === 'storefront_unlayered');
    const submit = trial.detail(report.handle,'button34','font-size',width);
    assert(submit && 'owner' in submit && submit.to === '22px' && submit.owner?.origin === 'storefront_unlayered');
  }
});

test('[PBT-16] distinguishes fully clipped, partial and uncertain text at both widths',async t => {
  const cases = [
    ['clip-path:inset(50%)','full'],
    ['clip-path:inset(0 100% 0 0)','full'],
    ['clip-path:circle(0px)','full'],
    ['clip-path:ellipse(50% 0% at center)','full'],
    ['clip-path:inset(4px)','partial'],
    ['clip-path:inset(10px 0)','full'],
    ['clip-path:inset(0 10%)','partial'],
    ['clip-path:inset(calc(50% - 1px))','unknown'],
    ['clip-path:inset(0)','none'],
    ['clip-path:polygon(0 0,100% 0,50% 100%)','unknown'],
    ['position:absolute;clip:rect(0,0,0,0)','full'],
    ['position:fixed;clip:rect(4px,80px,4px,0)','full'],
    ['position:absolute;clip:rect(0,40px,20px,0)','partial'],
    ['position:absolute;clip:rect(auto,auto,auto,auto)','none'],
    ['position:absolute;clip:rect(auto,1px,auto,0)','partial'],
    ['position:absolute;overflow:hidden;clip:rect(30px,100px,40px,0)','full'],
    ['position:absolute;overflow:clip;clip:rect(0,120px,20px,110px)','full'],
    ['position:absolute;clip:rect(30px,100px,40px,0)','unknown'],
    ['clip:rect(0,0,0,0)','none'],
  ] as const;
  const html = '<style>label{display:block;width:100px;height:20px}</style><main>' +
    cases.map((_,i) => '<label>Text ' + i + '</label>').join('') + '<div><label>Nested</label></div></main>';
  const css = cases.map(([rule],i) => 'label:nth-child(' + (i+1) + '){' + rule + '}').join('');
  const {trial,reference,target} = await pages(t,html,html + '<style>' + css + 'div{clip-path:inset(50%)}</style>');
  const report = await trial.compare(reference,target,{region:'main'});
  for (const width of ['390','1440']) {
    for (const [i,[rule,expected]] of cases.entries()) {
      const element = 'label' + (i+1);
      const visible = trial.detail(report.handle,element,'visible',width);
      assert(visible && 'to' in visible && visible.from === true && visible.to === (expected !== 'full'),rule);
      const clip = trial.detail(report.handle,element,'clipping',width);
      assert(clip && 'to' in clip && clip.to === expected,rule);
    }
    const nested = trial.detail(report.handle,'label' + (cases.length + 2),'visible',width);
    assert(nested && 'to' in nested && nested.to === false);
  }
  assert.equal(report.incomplete,true);
  assert.match(report.lines.join(' '),/unchecked .*clip/);
});

test('[PBT-16] counts text lines across mixed sizes and inline blocks without counting container rows',async t => {
  const html = `<style>p,a{display:block;font:16px monospace;width:320px}
    span{font-size:32px} a{line-height:1} a:last-child{line-height:0.8} strong{display:inline-block} p:first-child{white-space:nowrap}</style>
    <main><p>Small <span>Large</span></p><p>Small <span>Large</span></p>
    <a>Before <strong>After</strong></a><div><p>First</p><p>Second</p></div><a>Before <strong>Tight</strong></a></main>`;
  const {trial,reference,target} = await pages(t,html,html + '<style>p,a{width:9ch}</style>');
  const report = await trial.compare(reference,target,{region:'main'});
  for (const width of ['390','1440']) {
    for (const [element,expected] of [['paragraph3',false],['paragraph5',true],['link1',true],['link2',true],['container8',false]] as const) {
      const wrapped = trial.detail(report.handle,element,'wrapped',width);
      assert(wrapped && 'to' in wrapped,element);
      assert.equal(wrapped.from,false,element);
      assert.equal(wrapped.to,expected,element);
    }
  }
});

test('[PBT-12] reserves the selected disclosure among repeated controls at both widths',async t => {
  const buttons = Array.from({length:16},(_,i) =>
    '<button type="button" aria-expanded="false" aria-controls="panel">Menu ' + i + '</button>');
  const links = Array.from({length:16},(_,i) => '<a href="/item">Item ' + i + '</a>');
  const html = base + '<section>' + buttons.join('') + links.join(' ') + '</section><div hidden id="panel">Panel</div>';
  const click = `<script>document.querySelector('button:last-of-type').onclick = function() {
    panel.hidden = !panel.hidden; this.setAttribute('aria-expanded',String(!panel.hidden));
  }</script>`;
  const {trial,reference,target} = await pages(t,html + click,html);
  const report = await trial.compare(reference,target,{region:'section',trigger:16,states:['click']});
  assert.match(report.lines.join(' '),/24 matched @all/);
  for (const width of ['390','1440']) {
    const rest = trial.detail(report.handle,'button16','open',width);
    const clicked = trial.detail(report.handle,'button16','open',width + '/click');
    assert(rest && 'to' in rest && rest.from === false && rest.to === false);
    assert(clicked && 'to' in clicked && clicked.from === true && clicked.to === false);
  }
});

test('[PBT-24] attributes all four sources and the clipped part inside its CMS block', async t => {
  const html = `<main data-aimee-source="entry" data-aimee-entry-id="entry-1">
    <section data-aimee-block-id="outer" data-aimee-block-type="container" data-aimee-section-id="section-1">
      <form data-aimee-block-id="inner" data-aimee-block-type="newsletter">
        <label class="aimee-newsletter__label" data-aimee-part="wrong">Email</label>
      </form>
    </section></main>`;
  const css = `<style data-aimee-theme>:root { --aimee-text-color: #123456 }</style>
    <style>
      @layer aimee-blocks { label { color: var(--aimee-text-color); font-size: 12px } }
      @layer aimee-store { form label { font-size: 23px } }
      @layer aimee-blocks-settings { label { font-weight: 600 } }
      @layer aimee-block-css {
        [data-aimee-block-id="outer"] .aimee-newsletter__label {
          position: absolute; width: 1px; height: 1px; clip: rect(0,0,0,0); overflow: hidden;
        }
      }
      @container (width > 100px) { aside label { clip: auto } label { padding: 2px } }
      @scope (aside) { label { font-size: 15px } }
    </style>`;
  const {trial,reference,target} = await pages(t,html,html + css);
  const report = await trial.compare(reference,target,{region:'main'});
  assert.equal(report.incomplete,false);
  for (const width of ['390','1440']) {
    const owner = (property: string) => {
      const change = trial.detail(report.handle,'label3',property,width);
      assert(change && 'owner' in change && change.owner, property);
      assert.equal(change.owner.unsupported,false);
      return change.owner;
    };
    const color = owner('color');
    assert.equal(color.origin,'branding_token');
    assert.equal(color.computed,'rgb(18, 52, 86)');
    assert.equal(color.declaration?.value,'var(--aimee-text-color)');
    assert.deepEqual(color.declaration?.variables,[{name:'--aimee-text-color',origin:'branding_token'}]);
    const size = owner('font-size');
    assert.equal(size.origin,'store_stylesheet');
    assert.equal(size.declaration?.selector,'form label');
    assert.equal(size.computed,'23px');
    assert.equal(owner('font-weight').origin,'style_field');
    const clip = owner('clipping');
    assert.equal(clip.origin,'block_css');
    assert.equal(clip.entryId,'entry-1');
    assert.equal(clip.sectionId,'section-1');
    assert.equal(clip.blockId,'inner');
    assert.equal(clip.blockType,'newsletter');
    assert.equal(clip.part,'label');
    assert.deepEqual(clip.declaration,{
      property:'clip', value:'rect(0px, 0px, 0px, 0px)', important:false,
      layer:'aimee-block-css', scopeBlockId:'outer', selector:'[data-aimee-block-id="outer"] .aimee-newsletter__label',
    });
    assert.deepEqual(owner('visible'),clip);
    assert.equal(owner('width').computed,'1px');
    assert.equal(owner('height').declaration?.value,'1px');
  }
});

test('[PBT-24] limits uncertain winners to competing properties at the selected width', async t => {
  const html = '<main><p>First</p><p>Second</p></main>';
  const css = `<style>
    main { container-type: inline-size }
    @layer aimee-store { p { color: red; padding: 12px; font-size: 22px !important } }
    @media (min-width: 900px) {
      @container (width > 300px) { p:first-child { color: blue; font-size: 10px } }
    }
    @scope (main) { :scope > p:last-child { padding: 4px } }
    @scope (main) to (p:first-child) { p { padding-top: 8px } }
  </style>`;
  const {trial,reference,target} = await pages(t,html,html + css);
  const {handle} = await trial.compare(reference,target,{region:'main'});
  for (const width of ['390','1440']) {
    for (const element of ['paragraph1','paragraph2']) {
      for (const property of ['font-size','color','padding-left','padding-top']) {
        const change = trial.detail(handle,element,property,width);
        assert(change && 'owner' in change && change.owner);
        const uncertain = property === 'color' && element === 'paragraph1' && width === '1440' ||
          property.startsWith('padding-') && element === 'paragraph2';
        assert.equal(change.owner.unsupported,uncertain);
        assert.equal(change.owner.origin,uncertain ? 'unknown' : 'store_stylesheet');
        assert.equal(!!change.owner.declaration,!uncertain);
        assert.equal(change.owner.computed,change.to);
      }
    }
  }
});

test('[PBT-24] withholds private declaration content and traces inherited style and ancestor clips', async t => {
  const html = `<main data-aimee-source="entry" data-aimee-entry-id="outer">
    <div data-aimee-source="template"><span title="PRIVATE">Child</span></div></main>`;
  const css = `<style>
    @layer aimee-store { div { color: green; clip-path: inset(50%) } }
    span[title="PRIVATE"] { font-family: "PRIVATE"; font-weight: 700 }
  </style>`;
  const {trial,reference,target} = await pages(t,html,html + css);
  const {handle} = await trial.compare(reference,target,{region:'main'});
  for (const width of ['390','1440']) {
    for (const property of ['color','visible','font-family','font-weight']) {
      const change = trial.detail(handle,'span2',property,width);
      assert(change && 'owner' in change && change.owner?.declaration);
      assert.doesNotMatch(JSON.stringify(change),/PRIVATE/);
      assert.equal(change.owner.entryId,undefined);
      if (property === 'color' || property === 'visible') {
        assert.equal(change.owner.origin,'store_stylesheet');
        assert.equal(change.owner.declaration.ancestor,true);
        assert.equal(change.owner.declaration.selector,'div');
      } else {
        assert.equal(change.owner.declaration.selector,'withheld');
      }
    }
  }
});

test('[PBT-24] detects logical spacing and scope-relative selectors that override the reported winner', async t => {
  const html = '<main><p>Text</p></main>';
  const css = `<style>
    main { container-type: inline-size }
    @layer aimee-store { p { padding: 12px; color: red } }
    @container (width > 300px) { p { padding-inline: 8px } }
    @scope (main) { & > p { color: green } }
  </style>`;
  const {trial,reference,target} = await pages(t,html,html + css);
  const {handle} = await trial.compare(reference,target,{region:'main'});
  for (const width of ['390','1440']) {
    for (const [property,computed] of [['padding-left','8px'],['color','rgb(0, 128, 0)'],['padding-top','12px']]) {
      const change = trial.detail(handle,'paragraph1',property,width);
      assert(change && 'owner' in change && change.owner);
      assert.equal(change.owner.computed,computed);
      assert.equal(change.owner.unsupported,property !== 'padding-top');
      assert.equal(change.owner.origin,property === 'padding-top' ? 'store_stylesheet' : 'unknown');
      assert.equal(change.owner.declaration?.value,property === 'padding-top' ? '12px' : undefined);
    }
  }
});

test('[PBT-23] ignores wrapper changes and compares visible text across different markup',async t => {
  const left = '<main><section><p style="margin:0">Private copy</p></section></main>';
  const right = '<main><div><span style="display:block">Private copy</span></div></main>';
  const {trial,reference,target} = await pages(t,left,right);
  const options = {region:'main',widths:[390,1440]};
  const same = await trial.compare(reference,target,options);
  assert.deepEqual(same.lines,['1 matched @all']);
  await target.page.setContent(right + '<style>span{color:red}@media(max-width:500px){span{font-size:21px}}</style>');
  const changed = await trial.compare(reference,target,options);
  assert.match(changed.lines.join('\n'),/paragraph2 font-size .*21px .*@390$/m);
  assert.match(changed.lines.join('\n'),/paragraph2 color .*255, 0, 0.*@all$/m);
  assert.doesNotMatch(JSON.stringify(changed),/Private copy|unmatched|missing|extra/);
});

test('[PBT-23] ranks content, spacing, type and clipping before coverage and counts repeated changes',async t => {
  const html = '<main><label>Visible</label>' + '<p>Repeated</p>'.repeat(6) + '<h1>Title</h1></main>';
  const right = html.replace('<h1>Title</h1>','') +
    '<style>main{padding-left:12px}p{font-size:18px;clip-path:inset(1px)}@media(max-width:500px){label{display:none}}</style>';
  const {trial,reference,target} = await pages(t,html,right);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  const lines = report.lines.join('\n');
  assert.match(lines,/label1 visible true -> false storefront_unlayered @390/);
  assert.match(lines,/heading8 missing .*@all/);
  assert.match(lines,/padding-left .*12px/);
  assert.match(lines,/font-size .*18px .*\(6 affected\) @all/);
  assert.equal(report.lines.filter(line => line.includes('font-size')).length,1);
  assert.match(lines,/clipping none -> partial/);
  assert(lines.indexOf('missing') < lines.indexOf('padding-left'));
  assert(lines.indexOf('visible') < lines.indexOf('padding-left'));
  assert(lines.indexOf('padding-left') < lines.indexOf('font-size'));
  assert(lines.indexOf('font-size') < lines.indexOf('clipping'));
  assert.match(report.lines.at(-1)!,/matched/);
  assert(JSON.stringify(report.lines).length <= 1250);
});

test('[PBT-23] ignores inline splits but reports hidden button text and recolored link text',async t => {
  const controls = '<button><span>Menu</span></button><a href="/shop"><span>Shop</span></a>';
  const left = base + '<main><p>Hello world</p>' + controls + '</main>';
  const right = left.replace('Hello world','Hello <span>world</span>');
  const {trial,reference,target} = await pages(t,left,right);
  const options = {region:'main',widths:[390,1440]};
  const same = await trial.compare(reference,target,options);
  assert.deepEqual(same.lines,['5 matched @all']);
  const reverse = await trial.compare(target,reference,options);
  assert.deepEqual(reverse.lines,['5 matched @all']);
  await target.page.setContent(right + '<style>button span{visibility:hidden}a span{color:red}</style>');
  const report = await trial.compare(reference,target,options);
  assert.match(report.lines.join('\n'),/span4 visible true -> false storefront_unlayered @all/);
  assert.match(report.lines.join('\n'),/span5 color .*255, 0, 0.*@all/);
  assert.doesNotMatch(report.lines.join('\n'),/missing|extra/);
});

test('[PBT-23] distinguishes an inline wrapper from removed, added, hidden or restyled words',async t => {
  const split = '<main><p>Hello <span>world</span></p></main>';
  const {trial,reference,target} = await pages(t,split,'<main><p>Hello</p></main>');
  const options = {region:'main',widths:[390,1440]};
  const removed = await trial.compare(reference,target,options);
  assert.match(removed.lines.join('\n'),/span2 missing true -> false @all/);
  const paragraph = await trial.compare(reference,target,{...options,region:'p'});
  assert.match(paragraph.lines.join('\n'),/span1 missing true -> false @all/);
  const added = await trial.compare(target,reference,options);
  assert.match(added.lines.join('\n'),/target-span2 extra false -> true @all/);
  await reference.page.setContent('<main><p>Hello world</p></main>');
  await target.page.setContent(split + '<style>span{color:red}@media(max-width:500px){span{visibility:hidden}}</style>');
  const styled = await trial.compare(reference,target,options);
  assert.match(styled.lines.join('\n'),/target-span2 visible true -> false storefront_unlayered @390/);
  assert.match(styled.lines.join('\n'),/target-span2 color .*255, 0, 0.*@1440/);
  assert.doesNotMatch(styled.lines.join('\n'),/missing|extra/);
});

test('[PBT-23] keeps identical changes on different links tied to their affected widths',async t => {
  const html = base + '<style>a{font-size:16px}</style><main><a href="/one">One</a><a href="/two">Two</a></main>';
  const css = `<style>
    @media (width:390px) { a:first-child { font-size:18px } }
    @media (width:1440px) { a:last-child { font-size:18px } }
  </style>`;
  const {trial,reference,target} = await pages(t,html,html + css);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  const changes = report.lines.filter(line => line.includes('font-size'));
  assert.deepEqual(changes,[
    'link1 font-size 16px -> 18px storefront_unlayered @390',
    'link2 font-size 16px -> 18px storefront_unlayered @1440',
  ]);
});

test('[PBT-30] keeps region size, relative offsets and a single-width overflow in a crowded report',async t => {
  const html = '<style>main{height:600px}@media(width:390px){main{height:500px}}p{margin:0;line-height:24px}</style>' +
    '<main>' + Array.from({length:12},(_,i) => '<p>Row ' + i + '</p>').join('') + '<h1>Title</h1></main>';
  const css = '<style>body{padding-top:80px}main{padding-top:24px}p{font-family:monospace;clip-path:inset(1px)}' +
    Array.from({length:12},(_,i) => 'p:nth-child(' + (i+1) + '){color:rgb(0,0,' + (i+1) + ');padding-left:' + (i+1) + 'px}').join('') +
    '@media(width:1100px){p:first-child{width:1200px}}</style>';
  const {trial,reference,target} = await pages(t,html,html.replace('<h1>Title</h1>','') + css);
  const widths = [390,1100,1440,1920];
  const report = await trial.compare(reference,target,{region:'main',widths});
  const lines = report.lines.join('\n');
  assert(report.truncated);
  assert(JSON.stringify(report.lines).length <= 1250);
  assert.match(lines,/region0 height \+24px .*@all$/m);
  assert.equal(report.lines.filter(line => line.startsWith('region0 height ')).length,1);
  assert.match(lines,/paragraph1,2,3,4 y \+24px .*\(12 affected\) @all$/m);
  assert.match(lines,/heading13 missing .*@all/);
  assert.match(lines,/clipping none -> partial/);
  assert.match(lines,/overflow false -> true .*@1100$/m);
  assert.match(lines,/12 matched @all/);
  for (const width of widths) {
    const height = trial.detail(report.handle,'region0','height',String(width));
    assert(height && 'from' in height);
    const expected = width === 390 ? 500 : 600;
    assert.deepEqual([height.from,height.to],[expected,expected + 24]);
  }
  assert.deepEqual(report.loads,{reference:0,target:0});
});

test('[PBT-30] ignores a translation of the entire region',async t => {
  const html = '<main style="width:240px"><p style="margin-left:0.5px">Text</p></main>';
  const {trial,reference,target} = await pages(t,html,html + '<style>main{transform:translate(20.5px,80px)}</style>');
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  assert.deepEqual(report.lines,['1 matched @all']);
});
test('[PBT-31] traces a first visible block after a style node across different wrappers',async t => {
  const html = '<main style="display:flow-root"><h1 style="margin:0">Title</h1></main>';
  const targetHtml = `<style data-aimee-theme>:root{--aimee-space:24px}</style>
    <main style="display:flow-root" data-aimee-source="entry" data-aimee-entry-id="entry-1">
      <div><style>@layer aimee-blocks { .block:not(:first-child){margin-top:var(--aimee-space)} }</style>
        <div class="block" data-aimee-block-id="card" data-aimee-block-type="container">
          <h1 style="margin:0">Title</h1>
        </div></div></main>`;
  const {trial,reference,target} = await pages(t,html,targetHtml);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  assert.match(report.lines.join('\n'),/possible .*margin-top.*24px.*@all/);
  const change = trial.detail(report.handle,'heading1','y','390');
  assert(change && 'trace' in change && change.trace);
  assert.deepEqual([change.from,change.to],[0,24]);
  const {inference} = change.trace;
  assert.equal(inference?.element,'target-container2');
  assert.equal(inference?.previousStyle,true);
  assert.equal(inference?.owner?.blockId,'card');
  assert.equal(inference?.owner?.entryId,'entry-1');
  assert.equal(inference?.owner?.declaration?.selector,'.block:not(:first-child)');
  assert.deepEqual(inference?.owner?.declaration?.variables,[{name:'--aimee-space',origin:'branding_token'}]);
});

test('[PBT-31] finds nested padding and keeps the per-width relative measurements',async t => {
  const html = '<main><section><div><p style="margin:0">Text</p></div></section></main>';
  const css = '<style>body{margin-top:120px}div{padding-top:16px}@media(width:390px){div{padding-top:8px}}</style>';
  const {trial,reference,target} = await pages(t,html,html + css);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  for (const [width,px] of [['390',8],['1440',16]] as const) {
    const change = trial.detail(report.handle,'paragraph3','y',width);
    assert(change && 'trace' in change && change.trace);
    assert.deepEqual([change.from,change.to],[0,px]);
    const cause = change.trace.inference;
    assert.equal(cause?.element,'target-container2');
    assert.equal(cause?.property,'padding-top');
    assert.equal(cause?.from,'0px');
    assert.equal(cause?.to,px + 'px');
    assert.equal(cause?.owner?.declaration?.selector,'div');
  }
});

test('[PBT-31] leaves a page offset outside the selected region unexplained and unreported',async t => {
  const html = '<main><div><p>Text</p></div></main>';
  const {trial,reference,target} = await pages(t,html,'<aside style="height:70px"></aside>' + html);
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  assert.deepEqual(report.lines,['2 matched @all']);
});

test('[PBT-31] groups movement of positioned siblings once at the shared parent',async t => {
  const html = '<style>form{position:relative;height:80px;top:0}input,button{position:absolute;top:8px}' +
    'button{right:0}</style><main><form><input><button>Send</button></form></main>';
  const {trial,reference,target} = await pages(t,html,html + '<style>form{top:12px}</style>');
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  assert.equal(report.lines.filter(line => line.includes(' y +12px')).length,1);
  const change = trial.detail(report.handle,'button1','y','390');
  assert(change && 'trace' in change && change.trace);
  assert.equal(change.trace.inference?.property,'top');
  assert.equal(change.trace.inference?.owner?.declaration?.selector,'form');
  assert.equal(change.trace.inference?.element,'target-form2');
  assert.equal(change.trace.affected,3);
});

test('[PBT-31] identifies the unresolved rule, element and width without disclosing private values',async t => {
  const html = '<main><div><p style="margin:0">PRIVATE</p></div></main>';
  const {trial,reference,target} = await pages(t,html);
  await target.page.route('http://127.0.0.1:4199/**',route => route.fulfill({
    contentType:'text/css',body:'@media(width:390px){div{padding-left:18px}}',
  }));
  await target.page.addStyleTag({url:'http://127.0.0.1:4199/private.css?sample=PRIVATE'});
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  const change = trial.detail(report.handle,'paragraph2','x','390');
  assert(change && 'trace' in change && change.trace);
  assert.equal(change.trace.inference?.to,'18px');
  assert.equal(change.trace.inference?.owner?.declaration,undefined);
  assert.equal(report.incomplete,true);
  assert.match(report.lines.join('\n'),/unchecked .*target-container1 padding-left.*@390$/m);
  assert.doesNotMatch(JSON.stringify([report,change]),/PRIVATE|private.css/);
});

test('[PBT-31] follows the leading content inset on the resized axis ahead of wrapper offsets',async t => {
  const html = '<main><section><div><h1 style="margin:0">Text</h1></div></section></main>';
  const css = '<style>section{padding-top:24px;margin-left:40px}h1{position:relative;left:-40px}</style>';
  const {trial,reference,target} = await pages(t,html,html + css);
  const report = await trial.compare(reference,target,{region:'main',widths:[390,1440]});
  assert.match(report.lines[0],/heading3 y \+24px/);
  assert.match(report.lines.join('\n'),/possible target-section1 padding-top .* for heading3 y/);
});

test('[PBT-31] traces an end-anchored child to its containing block size',async t => {
  const html = '<main><div style="position:relative;height:80px;width:200px">' +
    '<button style="position:absolute;right:4px">Send</button></div></main>';
  const {trial,reference,target} = await pages(t,html,html.replace('200px','230px'));
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  const change = trial.detail(report.handle,'button1','x','390');
  assert(change && 'trace' in change && change.trace);
  assert.equal(change.trace.inference?.property,'width');
  assert.equal(change.trace.inference?.owner?.declaration?.value,'230px');
});

test('[PBT-31] reports a partial trace for padding on an unsampled wrapper',async t => {
  const html = '<main><p style="margin:0">Title</p></main>';
  const right = '<main><custom-panel style="display:block;padding-top:16px"><p style="margin:0">Title</p></custom-panel></main>';
  const {trial,reference,target} = await pages(t,html,right);
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  const change = trial.detail(report.handle,'paragraph1','y','390');
  assert(change && 'trace' in change && change.trace);
  assert.equal(change.trace.inference?.from,undefined);
  assert.equal(change.trace.inference?.owner?.declaration?.value,'16px');
  assert.match(report.lines.join('\n'),/unchecked target-ancestor1-of-1 padding-top reference counterpart @all/);
  assert.equal(report.incomplete,true);
});

test('[PBT-35] distinguishes positioning boxes and flags unsupported layers without retaining image URLs', async t => {
  const html = '<style>main{box-sizing:border-box;width:300px;height:200px;border:3px solid;padding:10px 15px;' +
    'background:linear-gradient(red,blue) 25% 75%/contain no-repeat padding-box}</style><main></main>';
  const {trial,reference,target} = await pages(t,html,html + '<style>main{background-origin:border-box}</style>');
  const report = await trial.compare(reference,target,{region:'main',widths:[390]});
  const area = trial.detail(report.handle,'region0','background-width','390');
  assert(area && 'from' in area);
  assert.equal(area.from,294);
  assert.equal(area.to,300);
  await target.page.addStyleTag({content:'main{background-image:url("data:,PRIVATE"),linear-gradient(red,blue)}'});
  const layered = await trial.compare(reference,target,{region:'main',widths:[390]});
  assert(layered.incomplete);
  assert.match(layered.lines.join(' '),/unchecked unsupported background area #0/);
  assert.doesNotMatch(JSON.stringify(layered),/PRIVATE|data:|gradient/);
});

test('[PBT-35] waits for late font changes and flags continuously moving layout', async t => {
  const {trial,reference,target} = await pages(t);
  await target.page.evaluate(() => {
    window.onresize = () => setTimeout(() => { document.querySelector('a')!.style.fontSize = '27px'; },75);
  });
  const report = await trial.compare(reference,target,scope);
  assert.match(report.lines.join(' '),/font-size 16px -> 27px/);
  await target.page.addStyleTag({content:'@keyframes move {to {padding-left:100px}} header {animation:move 1s infinite linear}'});
  const moving = await trial.compare(reference,target,scope);
  assert(moving.incomplete);
  assert.match(moving.lines.join(' '),/unchecked fonts\/layout timeout/);
});

test('[SPG-15] reports only the matched block renderer and ignores malformed and inherited markers', async t => {
  const html = header.replace('<header ', '<header data-aimee-renderer="blocks@1.2.3" ')
    .replace('<a ', '<a data-aimee-block-id="inner" data-aimee-block-type="cta" ');
  const {trial,reference,target} = await pages(t,html,html + '<style>a {font-size:23px}</style>');
  for (const marker of [null,'blocks@0.18.0-rc.2','blocks@0.18.0','blocks@1.0','blocks@1.0.2-x..y','private']) {
    if (marker) await target.page.locator('a').evaluate((el, value) => el.setAttribute('data-aimee-renderer',value),marker);
    const {handle} = await trial.compare(reference,{...target,revision:String(marker)},scope);
    const change = trial.detail(handle,'link1','font-size','390');
    assert(change && 'owner' in change);
    assert.equal(change.owner?.blockId,'inner');
    assert.equal(change.owner.renderer,marker === 'blocks@0.18.0-rc.2' || marker === 'blocks@0.18.0' ? marker : undefined);
  }
});
