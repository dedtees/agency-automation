const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const dir = process.argv[2], out = process.argv[3];
  for (const [name, vp] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]) {
    const p = await b.newPage({viewport: vp, deviceScaleFactor: 1});
    await p.goto('file://' + dir + '/index.html'); await p.waitForTimeout(500);
    await p.screenshot({path: `${out}-${name}.jpg`, fullPage: true, quality: 80, type:'jpeg'});
    await p.screenshot({path: `${out}-${name}-fold.jpg`, quality: 85, type:'jpeg'});
  }
  await b.close();
})();
