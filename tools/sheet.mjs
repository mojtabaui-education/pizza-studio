// Contact sheet: node tools/sheet.mjs out a b c   ->  shots/out.png from shots/a.png ...
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const [out, ...names] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage();
const h = +(process.env.H || 760);
await p.setContent(`<body style="margin:0;background:#222;display:inline-flex;gap:10px;padding:10px;font:14px sans-serif;color:#fff">${names.map((n) => `<div>${n}<br><img height=${h} src="data:image/png;base64,${readFileSync(`shots/${n}.png`).toString('base64')}"></div>`).join('')}`);
await (await p.$('body')).screenshot({ path: `shots/${out}.png` });
await b.close();
