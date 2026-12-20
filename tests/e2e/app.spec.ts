import { test, expect, type Page } from '@playwright/test';

const NAV_ID: Record<string, string> = { 基本: 'basic', 楽器: 'library', 楽器構成: 'tracks', 楽曲構成: 'structure', 時間: 'time', 辞典: 'dictionary', 出力: 'output', 保存: 'projects', 使い方: 'help' };
const nav = (page: Page, label: string) => page.locator(`.nav button[data-nav="${NAV_ID[label]}"]`).click();
async function startSample(page: Page, name = 'サンプルA') {
  await page.goto('./');
  await page.getByRole('button', { name: /プリセットから作る/ }).click();
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(page.locator('.grid')).toBeVisible();
}

test('初回は開始画面を表示し、サンプルを自動生成しない。外部へ通信しない', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  const t0 = Date.now();
  await page.goto('./');
  await expect(page.getByRole('button', { name: /かんたんに作る/ })).toBeVisible();
  const loadMs = Date.now() - t0;
  console.log('start screen ms', loadMs);
  expect(await page.evaluate(() => localStorage.getItem('mps:index'))).toBeNull();
  for (const n of ['かんたんに作る', '自分で細かく設計する', 'プリセットから作る', '保存データを開く']) await expect(page.getByRole('button', { name: new RegExp(n) })).toBeVisible();
  expect([...hosts].every((h) => h.startsWith('localhost'))).toBe(true);
  // 初回読み込みで音声ファイルを取得していない
  const res = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name));
  expect(res.some((u) => u.endsWith('.mp3'))).toBe(false);
});

test('かんたんモード：感情を選び、楽器を選び、Suno向けに出力できる', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /かんたんに作る/ }).click();
  await page.locator('#feel .field').first().getByRole('button', { name: '＋ 選ぶ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('searchbox').fill('切ない');
  await dlg.locator('.item-row', { hasText: '切ない' }).first().locator('input[type=checkbox]').check();
  await dlg.getByRole('button', { name: '閉じる' }).click();
  await nav(page, '楽器');
  const row = page.locator('.item-row', { hasText: 'ピアノ' }).filter({ hasText: 'piano' }).first();
  // 詳細ボタンは選択状態を変えない
  await row.getByRole('button', { name: '詳細' }).click();
  await expect(row.locator('input[type=checkbox]')).not.toBeChecked();
  await expect(row.locator('.item-detail')).toContainText('楽器の基本説明');
  await row.locator('input[type=checkbox]').check();
  await nav(page, '出力');
  const styles = page.getByRole('textbox', { name: 'Styles（スタイル）' });
  await expect(styles).toHaveValue(/piano carrying the main melody/);
  await expect(styles).toHaveValue(/bittersweet/i);
});

test('モード変更で設定を失わず、非表示の上位設定を表示・無効化できる', async ({ page }) => {
  await startSample(page);
  await page.getByRole('radio', { name: 'かんたん' }).click();
  await expect(page.locator('.hidden-banner')).toContainText('非表示の上位設定');
  await page.getByRole('button', { name: '確認・無効化' }).click();
  const item = page.locator('.hidden-list li', { hasText: '拍子' });
  await item.getByRole('button', { name: '無効化' }).click();
  await expect(item).toContainText('無効化中');
  await page.getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('radio', { name: '専門' }).click();
  await nav(page, '基本');
  await expect(page.locator('#expert')).toContainText('無効化中');
});

test('楽器構成エディターと楽曲構成エディターが同期する', async ({ page }) => {
  await startSample(page);
  const cell = page.getByRole('button', { name: /^チェロ・前半：休止/ });
  await cell.click();
  await expect(page.getByRole('button', { name: /^チェロ・前半：演奏/ })).toBeVisible();
  await nav(page, '楽曲構成');
  await expect(page.locator('.section-card').nth(1)).toContainText('チェロ');
  await page.getByRole('button', { name: '＋ 区間を追加' }).click();
  await nav(page, '楽器構成');
  await expect(page.locator('.grid thead th')).toHaveCount(6);
  // 区間の並べ替えも反映
  await nav(page, '楽曲構成');
  await page.locator('.section-card').nth(4).getByRole('button', { name: '前へ移動' }).click();
  await nav(page, '楽器構成');
  await expect(page.locator('.grid thead th').nth(4)).toContainText('区間5');
});

test('独奏の設定と復元、主旋律の受け渡し、Undo/Redo', async ({ page }) => {
  await startSample(page, 'サンプルC');
  await page.locator('.sec-head').nth(2).click();
  await page.getByRole('button', { name: '独奏にする…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'チェロ' }).click();
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.getByRole('button', { name: /^ピアノ・再現（二重奏）：休止/ })).toBeVisible();
  await page.locator('.sec-head').nth(2).click();
  await page.getByRole('button', { name: '独奏・合奏の前に戻す' }).click();
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.getByRole('button', { name: /^ピアノ・再現（二重奏）：演奏/ })).toBeVisible();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.getByRole('button', { name: /^ピアノ・再現（二重奏）：休止/ })).toBeVisible();
  await page.getByRole('button', { name: 'やり直す' }).click();
  await expect(page.getByRole('button', { name: /^ピアノ・再現（二重奏）：演奏/ })).toBeVisible();
});

test('スマホ幅で横はみ出しがなく、全画面を操作できる', async ({ page }, info) => {
  await startSample(page, 'サンプルB');
  for (const label of ['基本', '楽器', '楽器構成', '楽曲構成', '時間', '辞典', '出力', '保存', '使い方']) {
    await nav(page, label);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, `${label} overflow`).toBeLessThanOrEqual(1);
    if (info.project.name === 'mobile-chrome') await page.screenshot({ path: `reports/screens/mobile-${label}.png`, fullPage: false });
    else await page.screenshot({ path: `reports/screens/desktop-${label}.png`, fullPage: false });
  }
});

test('試聴：タップで読み込み・再生し、停止できる（自動再生しない）', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /かんたんに作る/ }).click();
  await nav(page, '楽器');
  const row = page.locator('.item-row', { hasText: 'ハープ' }).filter({ hasText: 'harp' }).first();
  await row.getByRole('button', { name: '詳細' }).click();
  const req = page.waitForResponse((r) => r.url().includes('/audio/vsco/INS-005/') && r.ok());
  await row.getByRole('button', { name: 'ハープを試聴' }).click();
  await req;
  await expect(row.getByRole('button', { name: 'ハープの試聴を停止' })).toBeVisible();
  await row.getByRole('button', { name: 'ハープの試聴を停止' }).click();
  await expect(row.getByRole('button', { name: 'ハープを試聴' })).toBeVisible();
  // 試聴未対応の楽器は代用音を鳴らさない
  await page.getByRole('searchbox').fill('尺八');
  const sh = page.locator('.item-row', { hasText: '尺八' }).first();
  await sh.getByRole('button', { name: '詳細' }).click();
  await expect(sh).toContainText('試聴未対応');
  await expect(sh.getByRole('button', { name: /試聴$/ })).toHaveCount(0);
  // 比較試聴：別の試聴で前を停止
  await nav(page, '辞典');
  await page.getByRole('tab', { name: /試聴ラボ/ }).click();
  await page.getByRole('button', { name: /比較試聴：同じ旋律を3つのテンポで/ }).click();
  await expect(page.locator('.demo', { hasText: '同じ旋律を3つのテンポで' }).getByRole('button', { name: '停止' })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /比較試聴：4\/4・3\/4・6\/8 の比較/ }).click();
  await expect(page.locator('.demo', { hasText: '同じ旋律を3つのテンポで' }).getByRole('button', { name: /比較試聴/ })).toBeVisible();
});

test('自動保存・再読み込みで復元、JSON書き出し', async ({ page }) => {
  await startSample(page);
  await nav(page, '保存');
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('.project-name')).toContainText('サンプルA');
  await nav(page, '保存');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '編集中をJSONで書き出す' }).click();
  const d = await dl;
  const p = await d.path();
  const fs = await import('node:fs');
  const j = JSON.parse(fs.readFileSync(p!, 'utf8'));
  expect(j.format).toBe('music-prompt-studio/project');
  expect(j.version).toBe(1);
  expect(j.tracks.length).toBe(5);
});

test('辞典：検索・詳細・関連項目・制作中の楽曲へ追加', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /かんたんに作る/ }).click();
  await nav(page, '辞典');
  await page.getByRole('searchbox').fill('Dorian');
  const row = page.locator('.dict-list .item-row').first();
  await row.getByRole('button', { name: '詳細' }).click();
  await expect(row).toContainText('出典・確認状況');
  await row.getByRole('button', { name: '制作中の楽曲に追加' }).click();
  await expect(page.locator('.toast')).toContainText('追加しました');
});

test('アクセシビリティ：名前のないボタンがない', async ({ page }) => {
  await startSample(page);
  for (const label of ['基本', '楽器構成', '楽曲構成', '出力']) {
    await nav(page, label);
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll('button')].filter((b) => !(b.getAttribute('aria-label') || b.textContent || '').trim()).length,
    );
    expect(unnamed, label).toBe(0);
  }
});

test('アプリ内確認ダイアログでトラック削除、JSONの貼り付け読み込み', async ({ page }) => {
  await startSample(page, 'サンプルC');
  await page.getByRole('button', { name: /チェロ（対旋律）のトラック操作/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除' }).click();
  const confirmDlg = page.getByRole('dialog', { name: '確認' });
  await confirmDlg.getByRole('button', { name: 'キャンセル' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除' }).click();
  await page.getByRole('dialog', { name: '確認' }).getByRole('button', { name: 'はい' }).click();
  await expect(page.locator('.grid tbody tr')).toHaveCount(1);
  const json = await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem('mps:settings')!).lastProjectId;
    return localStorage.getItem(`mps:p:${id}`);
  });
  await nav(page, '保存');
  await page.getByLabel('JSONを貼り付けて読み込む').fill(json || '');
  await page.getByRole('button', { name: '読み込む', exact: true }).click();
  await expect(page.locator('.project-name')).toContainText('（読み込み）');
});

test('AIアレンジ相談：設定・参考楽曲・プレビュー・コピー・保存・復元', async ({ page, context }, info) => {
  await startSample(page);
  await nav(page, '出力');
  await page.getByRole('tab', { name: 'AIアレンジ相談' }).click();
  await expect(page.locator('.consult')).toContainText('楽曲設計の取得状況');
  await page.getByRole('radio', { name: /設定厳守/ }).check();
  await page.getByRole('button', { name: '別アレンジの提案' }).click();
  await page.getByRole('button', { name: /参考楽曲（任意）/ }).click();
  await page.getByRole('button', { name: '＋ 参考楽曲を追加' }).click();
  await page.getByRole('button', { name: '＋ 参考楽曲を追加' }).click();
  const cards = page.locator('.ref-card');
  await expect(cards).toHaveCount(2);
  await cards.nth(0).getByLabel('楽曲名').fill('参考曲その一');
  await cards.nth(0).getByRole('button', { name: '音色' }).click();
  await cards.nth(1).getByLabel('楽曲名').fill('参考曲その二');
  await cards.nth(1).getByRole('button', { name: '楽曲構成' }).click();
  await page.getByLabel('追加要望・生成結果のフィードバック').fill('ハープは絶対に残してほしい。');
  const preview = page.getByRole('textbox', { name: '相談用の指示書' });
  await expect(preview).toHaveValue(/\*\*設定厳守\*\*/);
  await expect(preview).toHaveValue(/参考1：参考曲その一[\s\S]*音色[\s\S]*参考2：参考曲その二[\s\S]*楽曲構成/);
  await expect(preview).toHaveValue(/ハープは絶対に残してほしい。/);
  await expect(preview).toHaveValue(/後半[\s\S]*主旋律の担当が交代：ヴァイオリン/);
  // はみ出しなし
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (info.project.name === 'mobile-chrome') await page.screenshot({ path: 'reports/screens/mobile-AIアレンジ相談.png', fullPage: true });
  // コピー
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: '指示書をコピー' }).click();
  await expect(page.locator('.toast')).toContainText('コピーしました');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('# 音楽アレンジ相談：Moonlit Glen');
  // テキスト保存
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'テキスト保存' }).click();
  const d = await dl;
  const fs = await import('node:fs');
  expect(fs.readFileSync((await d.path())!, 'utf8')).toContain('## 14. 出力要件');
  // 保存・復元
  await page.waitForTimeout(700);
  await page.reload();
  await nav(page, '出力');
  await page.getByRole('tab', { name: 'AIアレンジ相談' }).click();
  await expect(page.getByRole('radio', { name: /設定厳守/ })).toBeChecked();
  await expect(page.getByRole('textbox', { name: '相談用の指示書' })).toHaveValue(/参考2：参考曲その二/);
  // 直接出力は従来どおり
  await page.getByRole('tab', { name: '直接出力' }).click();
  await expect(page.getByRole('textbox', { name: 'Styles（スタイル）' })).toHaveValue(/Celtic/);
});

test('アイコン・manifest・OGP・favicon が配信される', async ({ page, request }) => {
  await page.goto('./');
  const head = await page.evaluate(() => ({
    apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
    manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
    og: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    title: document.title,
  }));
  expect(head.apple).toBe('./icons/apple-touch-icon.png');
  expect(head.og).toBe('https://nyuriwossan.github.io/music-prompt-studio/icons/og-image.png');
  const base = page.url();
  const m = await (await request.get(new URL('manifest.webmanifest', base).href)).json();
  expect(m.icons.map((i: any) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const f of ['icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon-32.png', 'icons/icon-16.png', 'icons/favicon.ico', 'icons/og-image.png', ...m.icons.map((i: any) => i.src)]) {
    const r = await request.get(new URL(f, base).href);
    expect(r.ok(), f).toBe(true);
  }
  await expect(page.locator('img.start-logo')).toBeVisible();
});
