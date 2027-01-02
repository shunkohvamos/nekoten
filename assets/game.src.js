
// ぺんてん！公開版 — ペンギン12羽サバイバル（踏んだ六角タイルが抜け落ちる4層アリーナ）
// 4桁の部屋番号でCloudflare部屋サーバー（Durable Objects）につなぐ入力同期対戦と
// ペンギンの種類選択つき。記録保存なし。
function bootNekoten() {
"use strict";
const SOFTWARE_GL = (() => {
  try {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl2") || cv.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "") : "";
    // 名前が取れない実機GPUをソフトウェア扱いしない。ここで決めるのは
    // 解像度・層数・本数・影解像度などの性能段階だけで、画風は変えない。
    if (!name) return false;
    return /swiftshader|llvmpipe|software rasterizer|angle \(google[^)]*swiftshader|virgl/i.test(name);
  } catch { return false; }
})();
// ../../home/hatch/workspace/ts-spaces/mao-huorugaizu/client/src/game.ts
const THREE = window.THREE;
// iPhone/iPad判定（発熱とGPU帯域に合わせ初期解像度を抑え、実測で上げる）
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent || "")
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function initialQualityLevel() {
  if (SOFTWARE_GL) return 2;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (cores <= 4 || mem <= 2) return 2;
  if (IS_IOS) return 1; // pixelRatio上限1.75から開始し、安定したら0へ
  return cores >= 8 ? 0 : 1;
}
// 品質段階 0(最高)〜4(最軽量)。解像度・影・MSAA・被写界深度だけを段階調整し、
// 画風（色・モデル・本数の見え方）は段階で変えない
const QUALITY = {
  pixelRatioCap: [2, 1.75, 1.5, 1.25, 1],
  maxPixels: [4.4e6, 3.0e6, 2.2e6, 1.6e6, 1.15e6],
  shadowSize: [2048, 2048, 1536, 1024, 768],
  msaa: [4, 4, 2, 0, 0],
  dofBlur: [6, 5, 3.6, 0, 0],
  decorScale: [1, 1, 0.8, 0.58, 0.38],
  grassScale: [1, 1, 0.88, 0.72, 0.52],
  shadowEvery: [1, 1, 2, 2, 4]
};

// ../../home/hatch/workspace/ts-spaces/mao-huorugaizu/client/src/sim.ts
var DT = 1 / 60;
var CAT_R = 0.42;
var GRAV = -24;
// ---- 手触りの初期値（こだわる順1位）----
// タイル中心間隔は約1.77。ジャンプは約1.5枚分、腹すべりは約2枚分に収める。
var MAX_SPEED = 5.4;
var JUMP_V = 7.8;
var JUMP_AIR_DAMP = 0.82; // 跳んだ瞬間に横速度を少し落とし、跳び過ぎを防ぐ
var POUNCE_WINDUP = 0.15; // 腹すべりの予備動作（体を低くする）
var POUNCE_SPEED = 7.4;
var POUNCE_VY = 3.6;
var POUNCE_RECOVERY = 0.5; // 腹すべり着地後の起き上がりの代償
var KNOCKDOWN_TIME = 0.5; // 転倒から操作可能になるまで（0.4〜0.6の中央）
var COYOTE_TIME = 0.10;
var JUMP_BUFFER_TIME = 0.14;
var FOOT_R = 0.42; // 足元判定は円1つ。見た目（上面半径約0.87）より一回り大きく許す
var HITSTOP_BUMP = 0.04; // ペンギン同士の衝突（当事者のみ）
var HITSTOP_HIT = 0.05; // 腹すべり／羽パンチ命中（当事者のみ）
var HITSTOP_STUN = 0.09; // スタン確定の3発目（当事者のみ）
var HITSTOP_OUT = 0.12; // 脱落
var HITSTOP_WIN = 0.18; // 優勝
// 羽パンチ: 近くのペンギンを吹き飛ばす。射程は見た目より少し大きく許し判定、
// クールダウンで連打無双を防ぐ。吹き飛びは相手の状態で決まる:
// 接地した相手は平地で約2マス、空中の相手は踏ん張れないので約3マス飛ぶ
// （シミュレーション実測: 着地後の滑り・起き上がり跳びまで含めた最終変位。
// タイル中心間隔1.77で換算し、地上2.02マス／空中3.00マス）。
// 最下層以外では層間落下の保証（空気抵抗＋内向き寄せ＋縁クランプ）で
// 次の層に必ず着地するので、強くしても一気に全部は落ちない。
var PUNCH_RANGE = 1.45;
var PUNCH_ARC = 0.3; // 正面±約72度
var PUNCH_KNOCK_GROUND = 10.0; // 接地した相手: 平地で約2マス
var PUNCH_VY_GROUND = 4.1;
var PUNCH_KNOCK_AIR = 10.2; // 空中の相手: 平地で約3マス（高い位置から長く飛ぶ）
var PUNCH_VY_AIR = 4.4;
var PUNCH_STUN = 0.25; // 被弾側の操作不能（スタンとは別）
var PUNCH_COOLDOWN = 0.9;
var PUNCH_TIME = 0.24; // 足あとを振るアニメーション時間
// 体力ゲージ: 羽パンチ3発で切れて3秒スタン。回復は0→100%に2分
// （毎秒100/120）。スタン中も同じ速度で回復し続ける
var HP_MAX = 100;
var PUNCH_DAMAGE = 34; // 3発で100→66→32→0
var HP_REGEN = HP_MAX / 120;
var HP_STUN_TIME = 3;
var HIT_FLASH_TIME = 0.2; // 被弾フラッシュ: 白80ms→赤120ms減衰（顔を隠さない上限つき）
var LAYERS = 4;
// 層間距離は当初の3倍。下の層が上の層の陰に隠れず、落下先まで見渡せる。
var LAYER_GAP = 17.4;
var TILE_SIZE = 1.02;
// 下の層ほど半径+2ずつ大きくする（逆ピラミッド）。最上階の縁から外に落ちても
// 下の層の張り出しが受け止める。最下層の下だけが脱落。
// ただし張り出しだけでは落下中の横移動（層間17.4で約1.2秒）で飛び越えられるため、
// 層間落下中は手足を広げた空気抵抗＋内側への寄せを併用して着地を保証する（下記）。
var LAYER_RADII = [6, 8, 10, 12];
// ---- 層間落下の保証（最下層以外では一気に全部落ちない）----
// 自分の層より下に落ちていて下に受け止める層がある間だけ効く。通常のジャンプや
// 最下層からの落下には効かないので、跳び心地と最終層の緊張感はそのまま。
var FALL_DRAG = 3.1; // 横速度の空気抵抗（指数減衰 /秒）。吹き飛ばされても横に流れ続けない
var FALL_INWARD = 17; // 下の層の縁に近づくほど内側へ寄せる加速度（ペンギンが体をひねって戻る）
var FALL_OUTWARD_CONTROL = 0.12; // 落下中に外向きへ進む操作の効き（内向き・横向きは通常どおり）
var FALL_TANGENT_CONTROL = 0.55;
var CAT_COUNT = 12;
var TIME_LIMIT = 210; // 180秒でタイル0.8秒の強制決着圧、それでも残れば順位確定
// ---- サイクル3 ゲームフィール調整パラメータ（1か所に集約）----
// テンポ目標: CPUのみ中央値95〜115秒。序盤タイル2.0秒と層サイズは確定仕様で不変、
// 調整は終盤加速（残り6羽以下／75秒以降）とCPUの積極性だけで行う。
var FEEL = {
  tileBase: 2.0,          // 序盤のタイル寿命（確定仕様）
  tileLateStartAlive: 6,  // 短縮開始: 残り6羽以下
  tileLateStartTime: 75,  // または経過75秒の早い方
  tileByAlive: { 6: 1.8, 5: 1.65, 4: 1.5, 3: 1.38, 2: 1.25, 1: 1.25 },
  tileForcedTime: 180, tileForced: 0.8,
  hpRegenStopAlive: 4,    // 残り4羽以下は回復停止（決着を促す）
  hpStunLate: 2.5,        // 残り4羽以下のスタン時間
  endgamePunchMul: 1.3,   // 残り4羽以下は全CPUのパンチ積極性×1.3
  traumaHitMine: 0.15, traumaHitTaken: 0.3, traumaDecay: 1.4,
  fovPunchDeg: 3, flashMaxOpacity: 0.7,
  camFollowK: 4.5, camFallKY: 9, camLeadSec: 0.35, camLeadMax: 1.2,
  camZoomLate: 0.92, camZoomDuel: 0.86, camZoomBottom: 1.05, // 残り2羽はさらに寄って決着を見せる
  botWaitDist: 1.9 // CPUが床を温存して待つのは目標が近い時だけ（テンポ調整の要）
};
var layerY = (layer) => -layer * LAYER_GAP;
var SQRT3 = Math.sqrt(3);
function tileCenter(q, r) {
  return { x: TILE_SIZE * SQRT3 * (q + r / 2), z: TILE_SIZE * 1.5 * r };
}
function hexNorm(q, r) {
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}
// 位置の六角距離（タイル中心は整数、層の縁は半径+約0.5）。方向によらず
// 「あとどれだけ外か」を測れるので、落下保証の判定に使う。
function hexDist(x, z) {
  const q = (SQRT3 / 3 * x - z / 3) / TILE_SIZE;
  const r = 2 / 3 * z / TILE_SIZE;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}
// 層間落下中なら受け止める層（自分の次の層）を返す。自分の層の面より少し下まで
// 落ちた時点から効く。吹き飛ばされた直後（スタン中）は面より上でも早めに効かせ、
// パンチ／腹すべりの吹き飛ばしで下の層を飛び越えないようにする。
// 最下層にいるペンギンには効かない（最終層から落ちたら脱落のまま）。
function fallTargetLayer(cat) {
  if (cat.grounded || cat.layer >= LAYERS - 1)
    return -1;
  const plane = layerY(cat.layer);
  if (cat.y < plane - 0.18)
    return cat.layer + 1;
  if ((cat.stun > 0 || cat.hpStun > 0) && cat.y < plane + 0.35 && cat.vy < 2)
    return cat.layer + 1;
  // 自分の層の縁より外へ跳び出した時点から効かせる（ジャンプ／腹すべりで
  // 外へ跳んでも、下の層の縁を飛び越える前に横速度が落ちる）
  if (cat.y < plane + 1.2 && hexDist(cat.x, cat.z) > LAYER_RADII[cat.layer] + 0.55)
    return cat.layer + 1;
  return -1;
}
var DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
function axialAt(x, z) {
  const q = (SQRT3 / 3 * x - z / 3) / TILE_SIZE;
  const r = 2 / 3 * z / TILE_SIZE;
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds)
    rq = -rr - rs;
  else if (dr > ds)
    rr = -rq - rs;
  return { q: rq, r: rr };
}
var NAMES = [
  "あなた",
  "ぺんた",
  "くろ",
  "しろ",
  "うみ",
  "ぎん",
  "そら",
  "はな",
  "ゆき",
  "こおり",
  "もも",
  "ごま"
];

// ペンギンの種類: 色・模様・くちばしの形・頭の飾りで見分ける（性能差はなし）
var BREEDS = [
  { name: "コウテイペンギン", body: 0x35405a, belly: 0xffffff, beak: 0xf59a23, beakLower: 0xffb03a, feet: 0xf59a23, cheek: 0xffb03a, scale: 1.09, beakLen: 1.18, beakW: 0.9, desc: "オレンジの頬と大きな体。堂々とした王様", dot: "linear-gradient(180deg,#2b3448 58%,#ffffff 58%)" },
  { name: "アデリーペンギン", body: 0x2e3440, belly: 0xffffff, beak: 0xe86a4a, feet: 0xf59a23, eyeRing: 0xffffff, accessory: "scarf", accColor: 0xe83e4d, beakLen: 0.82, desc: "白いアイリングと赤いマフラー", dot: "linear-gradient(180deg,#23272f 58%,#ffffff 58%)" },
  { name: "ジェンツーペンギン", body: 0x424e5e, belly: 0xffffff, beak: 0xf2762e, feet: 0xf2762e, headBand: true, accessory: "cap", accColor: 0x2e9be6, beakLen: 1.05, desc: "白い頭帯と青いキャップ。泳ぎが速い", dot: "linear-gradient(180deg,#39424f 58%,#ffffff 58%)" },
  { name: "ヒゲペンギン", body: 0x39424f, belly: 0xffffff, beak: 0xf2762e, feet: 0xf59a23, face: 0xffffff, chinStrap: true, beakLen: 0.9, desc: "白い顔に黒い顎ひもが一本", dot: "linear-gradient(180deg,#ffffff 45%,#2e3542 45% 62%,#ffffff 62%)" },
  { name: "イワトビペンギン", body: 0x3d4656, belly: 0xffffff, beak: 0xd94f30, feet: 0xf2762e, crest: true, eye: 0x8a2b20, beakLen: 0.88, beakW: 1.08, desc: "黄色い冠羽と赤い目。岩場を跳ねる", dot: "linear-gradient(180deg,#ffc93c 22%,#333a47 22% 60%,#ffffff 60%)" },
  { name: "マゼランペンギン", body: 0x343b47, belly: 0xffffff, beak: 0xf59a23, beakLower: 0xffb03a, feet: 0xf59a23, band: 2, beakLen: 1.0, desc: "胸に黒い帯が二本", dot: "repeating-linear-gradient(180deg,#2a2f3a 0 9px,#ffffff 9px 15px,#2a2f3a 15px 19px,#ffffff 19px 30px)" },
  { name: "フンボルトペンギン", body: 0x3a414c, belly: 0xffffff, beak: 0xf2762e, beakLower: 0xffb03a, feet: 0xf59a23, band: 1, eyeRing: 0xf2b8c6, beakLen: 1.02, desc: "目のまわりのピンクと胸の帯一本", dot: "linear-gradient(180deg,#30363f 52%,#ffffff 52% 66%,#30363f 66% 74%,#ffffff 74%)" },
  { name: "ケープペンギン", body: 0x323945, belly: 0xffffff, beak: 0xf59a23, feet: 0xf59a23, band: 1, spots: true, eyeRing: 0xf2b8c6, beakLen: 0.95, desc: "お腹の斑点は指紋みたいに一羽ずつ違う", dot: "radial-gradient(circle at 35% 72%,#272c36 3px,transparent 4px),radial-gradient(circle at 62% 84%,#272c36 3px,transparent 4px),linear-gradient(180deg,#272c36 52%,#ffffff 52%)" },
  { name: "コガタペンギン", body: 0x4a6b8a, belly: 0xffffff, beak: 0xf59a23, feet: 0xf59a23, accessory: "bow", accColor: 0xff5d8f, scale: 0.89, beakLen: 0.78, beakW: 0.9, desc: "青い背中とピンクのリボン。一番小さい", dot: "linear-gradient(180deg,#4a6b8a 58%,#ffffff 58%)" },
  { name: "キガシラペンギン", body: 0x454f63, belly: 0xffffff, beak: 0xe86a4a, feet: 0xf59a23, face: 0xf7d774, eye: 0x6b5410, beakLen: 0.92, desc: "黄色い頭と黄色い目", dot: "linear-gradient(180deg,#f7d774 42%,#3a4152 42% 62%,#ffffff 62%)" },
  { name: "ヒナペンギン", body: 0x9aa3ad, belly: 0xf4f6f8, beak: 0xf59a23, feet: 0xf59a23, face: 0xf4f6f8, accessory: "knit", accColor: 0x22b39a, scale: 0.83, beakLen: 0.7, beakW: 0.85, desc: "灰色のふわふわとミントのニット帽", dot: "linear-gradient(180deg,#3ec6a7 26%,#9aa3ad 26% 62%,#f4f6f8 62%)" }
];
var BOT_BREEDS = [5, 10, 8, 1, 4, 9, 6, 7, 2, 0, 3, 5]; // CPUの種類配分
// CPUペンギンの名前プール。試合ごとにseedでシャッフルして割り当てるので、
// 同じ席が毎回同じ名前・同じ品種にならない（入力同期対戦でも全端末で同じ）。
var CPU_NAME_POOL = [
  "ぺんた", "くろ", "しろ", "うみ", "ぎん", "そら", "はな", "ゆき",
  "こおり", "もも", "ごま", "ぽん", "まる", "だいふく", "ぽんず",
  "わかめ", "こんぶ", "ひじき", "しらす", "たらこ", "さくら", "うめ",
  "すもも", "あんず", "かりん", "びわ", "ゆず", "かぼす", "すだち",
  "みぞれ", "あられ"
];
function seedRng(seed) {
  let st = (seed * 2654435761) >>> 0 || 1;
  return () => { st = (st + 1831565813) >>> 0; let t = st;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function shuffledBySeed(list, seed) {
  const rnd = seedRng(seed);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// CPU性格4種（試合ごとにシャッフルして個体へ割当。品種とは無関係）
// margin=足元タイル残り割合がこれを切る前に離れる / punch=射程内での使用確率/秒
// mistake=判断ミス率 / react=再判断までの遅れ / caution=安全タイル志向
// 強さは速度でなくミス頻度（mistake/miss/react/margin）で調整する。
// 2026-12-27 200試合シミュレーション: 旧値では1羽あたり優勝率が
// 慎重11.6%/意地悪8.7%/猪突猛進6.8%/ドジ3.5%（均等8.33%）と偏っていたため、
// 慎重のミスを増やしドジ・猪突猛進のミスを減らして
// 慎重9.5%/猪突猛進8.3%/意地悪7.5%/ドジ7.3%・テンポ中央値99.8秒に揃えた。
// サイクル11再検証（400試合）では慎重10.9%/猪突猛進8.2%/意地悪6.8%/ドジ5.9%と
// 慎重が再び強かったため、慎重のミスを増やしドジのミスを減らして再調整した。
var PERSONALITY_TYPES = {
  "慎重":     { name: "慎重",     speed: 0.64, miss: 0.22, caution: 0.45, react: 0.54, margin: 0.25, punch: 0.25, mistake: 0.075 },
  "猪突猛進": { name: "猪突猛進", speed: 0.95, miss: 0.37, caution: 0.32, react: 0.22, margin: 0.32, punch: 0.8,  mistake: 0.07 },
  "意地悪":   { name: "意地悪",   speed: 0.9,  miss: 0.3,  caution: 0.55, react: 0.25, margin: 0.38, punch: 1.05, mistake: 0.05 },
  "ドジ":     { name: "ドジ",     speed: 0.87, miss: 0.65, caution: 0.3,  react: 0.41, margin: 0.24, punch: 0.38, mistake: 0.125 }
};
// CPU11羽の配分: 慎重3・猪突猛進3・意地悪3・ドジ2（12番目はCPUのみ対戦用）
var PERSONALITY_DECK = ["慎重", "慎重", "慎重", "猪突猛進", "猪突猛進", "猪突猛進",
  "意地悪", "意地悪", "意地悪", "ドジ", "ドジ", "慎重"];
var PERSONALITIES = [
  { name: "player", speed: 1, miss: 0, caution: 0.5, react: 0.3, margin: 0.35, punch: 0, mistake: 0 },
  ...PERSONALITY_DECK.map((n) => PERSONALITY_TYPES[n])
];
function shuffledPersonalities(seed) {
  // seed決定的シャッフル（入力同期対戦でも全端末で同じ割当になる）
  let st = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { st = (st + 1831565813) >>> 0; let t = st;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const deck = [...PERSONALITY_DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  // 同じ性格でも個体ごとに少しだけ違う（反応・安全マージン・パンチ頻度など）。
  // 性格の強さの順序は崩さない小幅な揺らぎに抑える。
  const jit = (v, amt) => v * (1 + (rnd() * 2 - 1) * amt);
  return deck.map((n) => {
    const p = { ...PERSONALITY_TYPES[n] };
    p.speed = jit(p.speed, 0.04);
    p.react = jit(p.react, 0.15);
    p.margin = Math.max(0.16, Math.min(0.46, p.margin + (rnd() * 2 - 1) * 0.03));
    p.punch = jit(p.punch, 0.22);
    p.mistake = jit(p.mistake, 0.22);
    p.miss = Math.max(0.05, Math.min(0.8, p.miss + (rnd() * 2 - 1) * 0.04));
    p.caution = Math.max(0.1, Math.min(0.85, p.caution + (rnd() * 2 - 1) * 0.06));
    return p;
  });
}
var tileKey = (layer, q, r) => `${layer}:${q}:${r}`;
function createGame(seed = 12345, { botOnly = false, humans = null, localIndex = 0, breeds = null, names = null } = {}) {
  const humanSet = new Set(humans ?? (botOnly ? [] : [0]));
  const tiles = [];
  const tileIndex = new Map;
  for (let layer = 0;layer < LAYERS; layer++) {
    const radius = LAYER_RADII[layer];
    let idxInLayer = 0;
    for (let q = -radius;q <= radius; q++) {
      for (let r = -radius;r <= radius; r++) {
        if (hexNorm(q, r) > radius)
          continue;
        const { x, z } = tileCenter(q, r);
        const tile = {
          id: tiles.length,
          idx: idxInLayer++,
          layer,
          q,
          r,
          x,
          z,
          state: "intact",
          crackT: 0,
          crackTotal: 0,
          goneAt: null
        };
        tiles.push(tile);
        tileIndex.set(tileKey(layer, q, r), tile);
      }
    }
  }
  const botPersonalities = shuffledPersonalities(seed);
  // CPUペンギンの名前と品種は試合ごとにseedで割り当て直す。品種は全11種を
  // 重複なしで配るので見分けやすく、名前も人間席と被らない。
  const humanNames = new Set([...humanSet].map((seat) => (names?.[seat] || "").trim()).filter(Boolean));
  const cpuNames = shuffledBySeed(
    CPU_NAME_POOL.filter((n) => !humanNames.has(n)), seed ^ 0x9e3779b9);
  const cpuBreeds = shuffledBySeed(BREEDS.map((_, bi) => bi), seed ^ 0x85ebca6b);
  let botSeat = 0, cpuSeat = 0;
  const cats = NAMES.map((name, i) => {
    const ang = i / CAT_COUNT * Math.PI * 2;
    const rad = 6.6; // 最上階（半径6）の内側に全員収まる
    const isHuman = humanSet.has(i);
    const breedIdx = isHuman
      ? (breeds?.[i] ?? (i === localIndex ? 0 : BOT_BREEDS[i % BOT_BREEDS.length]))
      : cpuBreeds[cpuSeat % cpuBreeds.length];
    const breed = BREEDS[breedIdx] ?? BREEDS[0];
    const catName = isHuman ? (names?.[i] ?? name)
      : cpuNames[cpuSeat % cpuNames.length];
    if (!isHuman) cpuSeat++;
    // 仕草の個体差: 周期・位相・羽づくろい/あくび/伸びの頻度がペンギンごとに違う。
    // 性格でも寄せる（慎重は羽づくろい多め、ドジはあくび、猪突猛進は伸び）。
    const persName = isHuman ? "player" : botPersonalities[botSeat].name;
    const trnd = seedRng(seed * 31 + i * 1013904223);
    const groomBase = { "慎重": 1.35, "意地悪": 0.7, "ドジ": 0.9, "猪突猛進": 0.75 }[persName] ?? 1;
    const yawnBase = { "ドジ": 1.4, "慎重": 1.1, "猪突猛進": 0.6, "意地悪": 0.85 }[persName] ?? 1;
    const stretchBase = { "猪突猛進": 1.35, "ドジ": 1.1, "慎重": 0.8, "意地悪": 0.9 }[persName] ?? 1;
    const trait = {
      period: 11.5 + trnd() * 5,
      phase: trnd() * 14,
      groomMul: groomBase * (0.75 + trnd() * 0.55),
      yawnMul: yawnBase * (0.75 + trnd() * 0.55),
      stretchMul: stretchBase * (0.75 + trnd() * 0.55)
    };
    return {
      id: i,
      name: catName,
      trait,
      breed: breedIdx,
      jumpMul: 1,
      isHuman,
      isLocal: i === localIndex && !botOnly,
      isPlayer: i === localIndex && !botOnly,
      x: Math.cos(ang) * rad,
      y: 0,
      z: Math.sin(ang) * rad,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: Math.atan2(-Math.cos(ang), -Math.sin(ang)),
      grounded: true,
      groundTile: -1,
      layer: 0,
      coyote: 0,
      jumpBuffer: 0,
      pounced: false,
      pounceWindup: 0,
      prevJump: false,
      stun: 0,
      recovery: 0,
      knocked: false,
      hitstop: 0,
      bumpCooldown: 0,
      punchCooldown: 0,
      punchT: 0,
      punchBuffer: 0,
      hp: HP_MAX,
      hpStun: 0,
      hitFlash: 0,
      prevPunch: false,
      crouch: 0,
      squash: 0,
      squashT: 0,
      squashAmt: 0,
      roll: 0,
      rollDir: 1,
      rollAmt: 1.9,
      earLag: 1,
      tailPhase: i * 1.37,
      alive: true,
      placement: null,
      outAt: null,
      drops: 0,
      maxLayer: 0,
      punchHits: 0,
      punchThrown: 0,
      punchTaken: 0,
      stunCount: 0,
      stunInflicted: 0,
      koCount: 0,
      koVictims: [],
      lastHitBy: -1,
      lastHitAt: -99,
      personality: isHuman ? { ...PERSONALITIES[0] } : botPersonalities[botSeat],
      botPersonality: botPersonalities[botSeat++],
      targetTile: -1,
      decideT: 0,
      jumpCooldown: 0,
      rngState: seed * 2654435761 + i * 40503 >>> 0
    };
  });
  return {
    seed,
    t: 0,
    phase: "countdown",
    countdown: 2.4,
    cats,
    tiles,
    tileIndex,
    aliveCount: CAT_COUNT,
    winner: null,
    hitstop: 0
  };
}
function catRng(cat) {
  cat.rngState = cat.rngState + 1831565813 >>> 0;
  let t = cat.rngState;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
function tileAt(game, layer, x, z) {
  const { q, r } = axialAt(x, z);
  return game.tileIndex.get(tileKey(layer, q, r)) ?? null;
}
function intactNeighbors(game, tile) {
  let n = 0;
  for (const [dq, dr] of DIRS) {
    const t = game.tileIndex.get(tileKey(tile.layer, tile.q + dq, tile.r + dr));
    if (t && t.state === "intact")
      n++;
  }
  return n;
}
function supportTile(game, x, z, maxTopY) {
  // 足元判定は半径FOOT_Rの円1つ。中心が外れても円の縁がタイルに掛かれば支える
  // （見た目より一回り大きい許し判定。縁で理不尽に落ちない）。
  for (let layer = 0;layer < LAYERS; layer++) {
    if (layerY(layer) > maxTopY + 0.35)
      continue;
    const center = tileAt(game, layer, x, z);
    if (center && center.state !== "gone")
      return center;
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      const t = tileAt(game, layer, x + Math.cos(a) * FOOT_R, z + Math.sin(a) * FOOT_R);
      if (t && t.state !== "gone")
        return t;
    }
  }
  return null;
}
function crackDelay(t, aliveCount = CAT_COUNT) {
  // 踏んでから抜けるまで序盤は2.0秒（確定仕様）。短縮は終盤だけ:
  // 残り6羽以下、または経過75秒の早い方から残り羽数に応じて線形に圧を上げる。
  // 残り4羽で1.5秒、2羽で1.25秒、180秒到達で0.8秒（強制決着）。
  if (t >= FEEL.tileForcedTime) return FEEL.tileForced;
  let delay = FEEL.tileBase;
  if (aliveCount <= FEEL.tileLateStartAlive)
    delay = Math.min(delay, FEEL.tileByAlive[Math.max(1, aliveCount)] ?? FEEL.tileBase);
  if (t >= FEEL.tileLateStartTime)
    delay = Math.min(delay, Math.max(1.25, FEEL.tileBase - (t - FEEL.tileLateStartTime) * 0.01));
  return delay;
}
// 倒れる姿は毎回少し違う: 回転方向・量、耳と尻尾の遅れにランダム性を持たせる
function randomFallPose(cat) {
  cat.roll = 1;
  cat.rollDir = catRng(cat) < 0.5 ? -1 : 1;
  cat.rollAmt = 1.05 + catRng(cat) * 0.45; // 転倒の回転は控えめに（紙人形の宙返りにしない）
  cat.earLag = 0.65 + catRng(cat) * 0.75;
  cat.tailPhase = catRng(cat) * Math.PI * 2;
}
function pickTarget(game, cat) {
  const p = cat.personality;
  // 体力が残り1発分を切ったら慎重に安全なタイルを選ぶ
  const caution = Math.min(1, p.caution + (cat.hp <= PUNCH_DAMAGE ? 0.3 : 0));
  let layer = cat.layer;
  if (!cat.grounded && cat.vy < 0 && cat.y < layerY(cat.layer) - 0.6) {
    layer = Math.min(LAYERS - 1, cat.layer + 1);
  }
  let best = null;
  let bestScore = -Infinity;
  for (const tile of game.tiles) {
    if (tile.layer !== layer)
      continue;
    if (tile.state === "gone")
      continue;
    if (tile.state === "cracking" && tile.crackT < (tile.crackTotal || 2) * 0.29)
      continue;
    const dist = Math.hypot(tile.x - cat.x, tile.z - cat.z);
    if (dist > 6)
      continue;
    let score = 0;
    score += intactNeighbors(game, tile) * (0.35 + caution * 1.15);
    score -= dist * (0.75 + caution * 0.55);
    if (hexNorm(tile.q, tile.r) >= LAYER_RADII[tile.layer])
      score -= 1.4 * caution + 0.3;
    if (tile.id === cat.groundTile)
      score -= 2.5;
    if (tile.state === "cracking")
      score -= 1.2;
    const mid = tileAt(game, layer, (tile.x + cat.x) / 2, (tile.z + cat.z) / 2);
    if (dist > 2 && (!mid || mid.state === "gone"))
      score -= 1.6 * caution;
    for (const other of game.cats) {
      if (other.id === cat.id || !other.alive)
        continue;
      if (Math.hypot(other.x - tile.x, other.z - tile.z) < 2.1)
        // 意地悪は他のペンギンの近くを好み、他は距離を取る
        score += p.name === "意地悪" ? 0.9 : -1.1;
    }
    // 猪突猛進は遠くの新鮮なタイルへ突っ込む（床を焼いて試合を進める）
    if (p.name === "猪突猛進" && tile.state === "intact") score += dist * 0.22;
    score += catRng(cat) * (2.6 - caution * 2 + (p.mistake ?? 0) * 14);
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  cat.targetTile = best ? best.id : -1;
  cat.decideT = p.react + catRng(cat) * 0.2;
}
function botInput(game, cat) {
  const p = cat.personality;
  const input = { mx: 0, mz: 0, jump: false, punch: false };
  if (!cat.alive || cat.hpStun > 0)
    return input;
  cat.decideT -= DT;
  const target = cat.targetTile >= 0 ? game.tiles[cat.targetTile] : undefined;
  const targetBad = !target || target.state === "gone" || target.state === "cracking" && target.crackT < (target.crackTotal || 2) * 0.24;
  if (cat.decideT <= 0 || targetBad)
    pickTarget(game, cat);
  const t2 = cat.targetTile >= 0 ? game.tiles[cat.targetTile] : undefined;
  if (!t2)
    return input;
  const dx = t2.x - cat.x, dz = t2.z - cat.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.4 && cat.grounded) {
    cat.decideT = 0;
    return input;
  }
  const groundTile = cat.groundTile >= 0 ? game.tiles[cat.groundTile] : undefined;
  if (cat.grounded && groundTile?.state === "cracking" && dist < FEEL.botWaitDist) {
    // 安全マージン: 残り割合がmarginを切る前に離れる（意地悪38%／ドジ24%）。
    let margin = p.margin ?? 0.35;
    if (game.aliveCount <= 4 && p.name === "慎重") margin = 0.25;
    if (groundTile.crackT > (groundTile.crackTotal || 2) * margin)
      return input;
  }
  const len = dist || 1;
  const dirX = dx / len, dirZ = dz / len;
  const wobble = p.miss > 0.6 ? Math.sin(game.t * 2.3 + cat.id * 1.7) * 0.4 : 0;
  input.mx = dirX - dirZ * wobble;
  input.mz = dirZ + dirX * wobble;
  const m = Math.hypot(input.mx, input.mz);
  if (m > 1) {
    input.mx /= m;
    input.mz /= m;
  }
  if (cat.grounded && cat.jumpCooldown <= 0) {
    const ahead = tileAt(game, cat.layer, cat.x + dirX * 1.05, cat.z + dirZ * 1.05);
    const holeAhead = !ahead || ahead.state === "gone";
    const ground = cat.groundTile >= 0 ? game.tiles[cat.groundTile] : undefined;
    const aboutToDrop = ground?.state === "cracking" && ground.crackT < (ground.crackTotal || 2) * 0.21 && dist > 1.9;
    if (holeAhead && dist > 1.25 || aboutToDrop) {
      if (catRng(cat) > p.miss * 0.45) {
        input.jump = true;
        cat.jumpCooldown = 0.75;
      } else {
        cat.jumpCooldown = 0.3;
      }
    }
  }
  if (!cat.grounded && !cat.pounced && cat.pounceWindup <= 0 && cat.vy < 0.5 && dist > 2.9) {
    // 予備動作＋着地後0.5秒の代償があるので、遠いときだけ時々使う
    if (catRng(cat) < 0.006 + (1 - p.caution) * 0.016)
      input.jump = true;
  }
  // 体力の減った相手が近くにいたら寄って狙う（あと1発のペンギンは
  // 慎重なペンギンでも追う。足元が抜けかけなら逃げる方を優先）
  if (cat.grounded && cat.hpStun <= 0) {
    const gt = cat.groundTile >= 0 ? game.tiles[cat.groundTile] : undefined;
    const urgent = gt?.state === "cracking" && gt.crackT < (gt.crackTotal || 2) * 0.35;
    if (!urgent) {
      let prey = null, preyScore = Infinity;
      const seekRange = p.name === "意地悪" ? 5.6 : p.name === "猪突猛進" ? 5.2 : 4.6;
      for (const other of game.cats) {
        if (other.id === cat.id || !other.alive || other.hpStun > 0) continue;
        if (Math.abs(other.y - cat.y) > 1.2) continue;
        if (p.name !== "意地悪" && other.hp > 66) continue;
        if (p.caution >= 0.85 && other.hp > PUNCH_DAMAGE) continue;
        const d = Math.hypot(other.x - cat.x, other.z - cat.z);
        if (d < 1.15 || d > seekRange) continue;
        // 意地悪は危険タイル上・縁際の相手を優先して狙う
        const ogt = other.groundTile >= 0 ? game.tiles[other.groundTile] : null;
        const vulnerable = (ogt?.state === "cracking" && ogt.crackT < (ogt.crackTotal || 2) * 0.4)
          || hexNorm(Math.round(other.x), Math.round(other.z)) >= LAYER_RADII[other.layer] - 1;
        const score = d + other.hp / HP_MAX * 2 - (p.name === "意地悪" && vulnerable ? 2.2 : 0);
        if (score < preyScore) { preyScore = score; prey = other; }
      }
      if (prey) {
        const d = Math.hypot(prey.x - cat.x, prey.z - cat.z) || 1;
        input.mx = (prey.x - cat.x) / d;
        input.mz = (prey.z - cat.z) / d;
      }
    }
  }
  // 羽パンチ: 近くに相手がいたら性格で頻度差（猪突猛進ほどよく振る）
  if (cat.grounded && cat.punchCooldown <= 0 && cat.stun <= 0 && cat.hpStun <= 0 && cat.recovery <= 0) {
    // 体力の少ない相手を優先して狙う（あと1発でスタンするペンギンが最優先）
    let nearest = null, nearestDist = PUNCH_RANGE, bestScore = Infinity;
    for (const other of game.cats) {
      if (other.id === cat.id || !other.alive || other.hpStun > 0) continue;
      if (Math.abs(other.y - cat.y) > 1.2) continue;
      const d = Math.hypot(other.x - cat.x, other.z - cat.z);
      if (d >= PUNCH_RANGE) continue;
      const score = d - (1 - other.hp / HP_MAX) * 0.6;
      if (score < bestScore) { bestScore = score; nearestDist = d; nearest = other; }
    }
    let punchRate = p.punch ?? 0.3;
    if (game.aliveCount <= 4) {
      punchRate *= FEEL.endgamePunchMul;
      if (p.name === "猪突猛進" || p.name === "意地悪") punchRate *= 1.5;
    }
    if (nearest && catRng(cat) < punchRate * DT) {
      input.punch = true;
      // 相手の方を向いて振る（ドジは15%で方向を外す）
      const d = nearestDist || 1;
      let mx = (nearest.x - cat.x) / d, mz = (nearest.z - cat.z) / d;
      if (p.name === "ドジ" && catRng(cat) < 0.15) { const t = mx; mx = -mz; mz = t; }
      input.mx = mx;
      input.mz = mz;
    }
  }
  return input;
}
function stepGame(game, playerInput = { mx: 0, mz: 0, jump: false }, remoteInputs = null) {
  const events = [];
  if (game.phase === "countdown") {
    game.countdown -= DT;
    if (game.countdown <= 0) {
      game.phase = "running";
      events.push({ type: "start" });
    }
    return events;
  }
  if (game.phase !== "running")
    return events;
  // 脱落ヒットストップ: 全体を120ms止めて「落ちた」瞬間を読ませる
  if (game.hitstop > 0) {
    game.hitstop = Math.max(0, game.hitstop - DT);
    return events;
  }
  game.t += DT;
  for (const tile of game.tiles) {
    if (tile.state !== "cracking")
      continue;
    tile.crackT -= DT;
    if (tile.crackT <= 0) {
      tile.state = "gone";
      tile.goneAt = game.t;
    }
  }
  for (const cat of game.cats) {
    if (!cat.alive)
      continue;
    const input = cat.isHuman
      ? (remoteInputs?.[cat.id] ?? (cat.isLocal ? playerInput : { mx: 0, mz: 0, jump: false }))
      : botInput(game, cat);
    // 衝突ヒットストップは当事者のみ止める（他は動き続ける）
    if (cat.hitstop > 0) {
      cat.hitstop = Math.max(0, cat.hitstop - DT);
      cat.prevJump = !!input.jump;
      cat.prevPunch = !!input.punch;
      continue;
    }
    cat.jumpCooldown = Math.max(0, cat.jumpCooldown - DT);
    cat.punchCooldown = Math.max(0, cat.punchCooldown - DT);
    cat.punchT = Math.max(0, cat.punchT - DT);
    cat.bumpCooldown = Math.max(0, cat.bumpCooldown - DT);
    const prevStun = cat.stun, prevRecovery = cat.recovery;
    const prevHpStun = cat.hpStun;
    cat.stun = Math.max(0, cat.stun - DT);
    cat.recovery = Math.max(0, cat.recovery - DT);
    cat.hpStun = Math.max(0, cat.hpStun - DT);
    cat.hitFlash = Math.max(0, cat.hitFlash - DT);
    // 体力は2分で0→100%のペースで回復（スタン中も止まらない）。
    // 残り4羽以下では回復停止し、3発スタンの意味を終盤に残す。
    if (cat.hp < HP_MAX && game.aliveCount > FEEL.hpRegenStopAlive)
      cat.hp = Math.min(HP_MAX, cat.hp + HP_REGEN * DT);
    // 着地スクワッシュは150msで復帰
    cat.squashT = Math.max(0, cat.squashT - DT);
    cat.squash = cat.squashAmt * Math.min(1, cat.squashT / 0.15);
    // 起き上がり: 転倒・腹すべり着地の代償が明けたら小ジャンプ＋鳴き声（イベント）
    if (cat.grounded && cat.alive && cat.hpStun <= 0 &&
        ((prevStun > 0 && cat.stun <= 0 && cat.knocked) ||
         (prevHpStun > 0 && cat.hpStun <= 0) ||
         (prevRecovery > 0 && cat.recovery <= 0))) {
      cat.knocked = false;
      cat.vy = 3.4;
      cat.grounded = false;
      cat.groundTile = -1;
      cat.coyote = 0;
      events.push({ type: "getup", cat: cat.id });
    }
    if (input.jump && !cat.prevJump)
      cat.jumpBuffer = JUMP_BUFFER_TIME;
    else
      cat.jumpBuffer = Math.max(0, cat.jumpBuffer - DT);
    cat.prevJump = !!input.jump;
    cat.coyote = cat.grounded ? COYOTE_TIME : Math.max(0, cat.coyote - DT);
    // 体を低くする予備動作／起き上がり姿勢（描画用に滑らかに追従）
    const crouchTarget = cat.pounceWindup > 0 ? 1
      : cat.recovery > 0 ? 0.85
      : (cat.hpStun > 0 && cat.grounded) ? 0.9
      : (cat.stun > 0 && cat.grounded) ? 0.65 : 0;
    cat.crouch += (crouchTarget - cat.crouch) * Math.min(1, DT * 14);
    const speedCap = MAX_SPEED * cat.personality.speed;
    const canMove = cat.stun <= 0 && cat.hpStun <= 0 && cat.recovery <= 0 && cat.pounceWindup <= 0;
    // 層間落下中か（受け止める層がある落下だけ空気抵抗と内向き寄せが効く）
    const fallTarget = fallTargetLayer(cat);
    if (canMove) {
      const accel = cat.grounded ? 44 : 21;
      let accelX = input.mx * accel, accelZ = input.mz * accel;
      if (fallTarget >= 0) {
        // 落下中は外向きへ進む操作だけ弱める（内側へ戻る・横へずれる操作は残す）。
        // 外へ押し続けても下の層を飛び越えられないための保証の一部。
        const d = Math.hypot(cat.x, cat.z);
        if (d > 0.001) {
          const rx = cat.x / d, rz = cat.z / d;
          const radial = accelX * rx + accelZ * rz;
          const tangX = (accelX - radial * rx) * FALL_TANGENT_CONTROL;
          const tangZ = (accelZ - radial * rz) * FALL_TANGENT_CONTROL;
          const radialScale = radial > 0 ? FALL_OUTWARD_CONTROL : 1;
          accelX = tangX + radial * radialScale * rx;
          accelZ = tangZ + radial * radialScale * rz;
        }
      }
      cat.vx += accelX * DT;
      cat.vz += accelZ * DT;
      const hs = Math.hypot(cat.vx, cat.vz);
      const cap = cat.pounced ? Math.max(speedCap, hs - 7 * DT) : speedCap;
      if (hs > cap && hs > 0) {
        cat.vx *= cap / hs;
        cat.vz *= cap / hs;
      }
      if (cat.grounded && Math.abs(input.mx) < 0.05 && Math.abs(input.mz) < 0.05) {
        const f = Math.max(0, 1 - 10 * DT);
        cat.vx *= f;
        cat.vz *= f;
      }
      if (Math.abs(input.mx) > 0.05 || Math.abs(input.mz) > 0.05) {
        cat.facing = Math.atan2(input.mx, input.mz);
      }
    } else if (cat.grounded) {
      // 起き上がり中は滑って止まる（代償が目に見える）
      const f = Math.max(0, 1 - 7 * DT);
      cat.vx *= f;
      cat.vz *= f;
    }
    // 腹すべり予備動作0.15秒: 体を低くして溜め、明けたら突進
    if (cat.pounceWindup > 0) {
      cat.pounceWindup = Math.max(0, cat.pounceWindup - DT);
      if (cat.pounceWindup <= 0 && cat.alive) {
        cat.pounced = true;
        cat.vx = Math.sin(cat.facing) * POUNCE_SPEED;
        cat.vz = Math.cos(cat.facing) * POUNCE_SPEED;
        cat.vy = POUNCE_VY * (cat.jumpMul || 1);
        randomFallPose(cat);
        events.push({ type: "pounce", cat: cat.id });
      }
    }
    if (cat.jumpBuffer > 0 && cat.stun <= 0 && cat.hpStun <= 0 && cat.recovery <= 0 && cat.pounceWindup <= 0) {
      if (cat.grounded || cat.coyote > 0) {
        cat.vy = JUMP_V * (cat.jumpMul || 1);
        cat.vx *= JUMP_AIR_DAMP;
        cat.vz *= JUMP_AIR_DAMP;
        cat.grounded = false;
        cat.coyote = 0;
        cat.jumpBuffer = 0;
        cat.pounced = false;
        events.push({ type: "jump", cat: cat.id });
      } else if (!cat.pounced) {
        // 空中でもう一度: 即発射ではなく予備動作に入る（相手にも読める）
        cat.pounceWindup = POUNCE_WINDUP;
        cat.jumpBuffer = 0;
        cat.vx *= 0.5;
        cat.vz *= 0.5;
        cat.vy = Math.max(cat.vy, 0.6);
        events.push({ type: "windup", cat: cat.id });
      }
    }
    // 羽パンチ: 正面の近いペンギンを少し吹き飛ばす（判定は見た目より少し大きく）。
    // クールダウン明け直前に押しても拾う入力バッファ付き（押しっぱなし連打はしない）
    if (input.punch && !cat.prevPunch) cat.punchBuffer = 0.16;
    else cat.punchBuffer = Math.max(0, (cat.punchBuffer || 0) - DT);
    if (cat.punchBuffer > 0 && cat.punchCooldown <= 0 &&
        cat.stun <= 0 && cat.hpStun <= 0 && cat.recovery <= 0 && cat.pounceWindup <= 0) {
      cat.punchBuffer = 0;
      cat.punchCooldown = PUNCH_COOLDOWN;
      cat.punchT = PUNCH_TIME;
      cat.punchThrown++;
      // 方向補助（人間のみ）: 射程の少し外側・正面±約55度以内にペンギンがいれば、
      // 体をそちらへ軽く向けてから振る。背後や遠くのペンギンへは吸い付かない
      if (cat.isHuman) {
        let best = null, bestScore = -1;
        for (const other of game.cats) {
          if (other.id === cat.id || !other.alive || other.stun > 0 || other.hpStun > 0) continue;
          if (Math.abs(other.y - cat.y) > 1.2) continue;
          const dx = other.x - cat.x, dz = other.z - cat.z;
          const d = Math.hypot(dx, dz);
          if (d > PUNCH_RANGE * 1.25 || d <= 0.0001) continue;
          const dot = (dx * Math.sin(cat.facing) + dz * Math.cos(cat.facing)) / d;
          if (dot < 0.55) continue;
          const score = dot - d / (PUNCH_RANGE * 4);
          if (score > bestScore) { bestScore = score; best = other; }
        }
        if (best) {
          const want = Math.atan2(best.x - cat.x, best.z - cat.z);
          let da = want - cat.facing;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          cat.facing += Math.max(-0.65, Math.min(0.65, da));
        }
      }
      const fx = Math.sin(cat.facing), fz = Math.cos(cat.facing);
      cat.vx += fx * 1.5;
      cat.vz += fz * 1.5;
      let victim = null, victimDist = PUNCH_RANGE;
      for (const other of game.cats) {
        if (other.id === cat.id || !other.alive || other.stun > 0 || other.hpStun > 0) continue;
        if (Math.abs(other.y - cat.y) > 1.2) continue;
        const dx = other.x - cat.x, dz = other.z - cat.z;
        const d = Math.hypot(dx, dz);
        if (d >= victimDist || d <= 0.0001) continue;
        if ((dx * fx + dz * fz) / d < PUNCH_ARC) continue;
        victim = other;
        victimDist = d;
      }
      if (victim) {
        const dx = victim.x - cat.x, dz = victim.z - cat.z;
        const d = Math.hypot(dx, dz) || 1;
        // 相手が空中なら強く、タイルに接地していれば弱く吹き飛ばす
        const airborne = !victim.grounded;
        const knock = airborne ? PUNCH_KNOCK_AIR : PUNCH_KNOCK_GROUND;
        victim.vx = dx / d * knock;
        victim.vz = dz / d * knock;
        // 空中の相手は跳び上がりの勢いを消さない（下向きなら持ち上げる）
        victim.vy = airborne ? Math.max(victim.vy, PUNCH_VY_AIR) : PUNCH_VY_GROUND;
        victim.grounded = false;
        victim.groundTile = -1;
        victim.stun = PUNCH_STUN;
        victim.hitFlash = HIT_FLASH_TIME;
        victim.hp = Math.max(0, victim.hp - PUNCH_DAMAGE);
        cat.punchHits++;
        victim.punchTaken++;
        victim.lastHitBy = cat.id;
        victim.lastHitAt = game.t;
        let stunConfirmed = false;
        if (victim.hp <= 0 && victim.hpStun <= 0) {
          victim.hpStun = game.aliveCount <= 4 ? FEEL.hpStunLate : HP_STUN_TIME;
          victim.stunCount++;
          cat.stunInflicted++;
          stunConfirmed = true;
          events.push({ type: "hpStun", cat: victim.id, by: cat.id });
        }
        victim.knocked = true;
        victim.recovery = 0;
        victim.pounceWindup = 0;
        victim.squashAmt = 0.2;
        victim.squashT = 0.15;
        victim.squash = 0.2;
        randomFallPose(victim);
        // ヒットストップは当事者のみ: 通常50ms、スタン確定の3発目は90ms
        victim.hitstop = stunConfirmed ? HITSTOP_STUN : HITSTOP_HIT;
        cat.hitstop = stunConfirmed ? HITSTOP_STUN : HITSTOP_HIT;
        events.push({ type: "punchHit", cat: victim.id, by: cat.id, air: airborne ? 1 : 0, stun: stunConfirmed ? 1 : 0 });
      } else {
        events.push({ type: "punch", cat: cat.id });
      }
    }
    cat.prevPunch = !!input.punch;
    const prevY = cat.y;
    const prevLayer = cat.layer;
    // 予備動作中は落下を緩めて溜めを読ませる
    cat.vy += (cat.pounceWindup > 0 ? GRAV * 0.22 : GRAV) * DT;
    // 層間落下の保証: 手足を広げた空気抵抗で横速度を落とし、下の層の縁に
    // 近づくほど内側へ寄せる。半径+2の張り出しと合わせて、縁から最大速度で
    // 外向きに落ちても／パンチで吹き飛ばされても次の層に着地する。
    const fallNow = fallTargetLayer(cat);
    if (fallNow >= 0) {
      const drag = Math.exp(-FALL_DRAG * DT);
      cat.vx *= drag;
      cat.vz *= drag;
      const hd = hexDist(cat.x, cat.z);
      const soft = LAYER_RADII[fallNow] - 0.6;
      if (hd > soft) {
        const d = Math.hypot(cat.x, cat.z) || 1;
        const pull = FALL_INWARD * Math.min(1, (hd - soft) / 1.2);
        cat.vx -= cat.x / d * pull * DT;
        cat.vz -= cat.z / d * pull * DT;
      }
    }
    cat.x += cat.vx * DT;
    cat.y += cat.vy * DT;
    cat.z += cat.vz * DT;
    if (fallNow >= 0) {
      // 最後の保証: 下の層の縁の真上より外へは出ない（縁を掴むように落ちる）。
      // 上の空気抵抗と内向き寄せで、ここに触れるのは吹き飛ばし級の勢いだけ。
      const limit = LAYER_RADII[fallNow] + 0.12;
      const hd = hexDist(cat.x, cat.z);
      if (hd > limit) {
        const scale = limit / hd;
        cat.x *= scale;
        cat.z *= scale;
        const d = Math.hypot(cat.x, cat.z) || 1;
        const outward = (cat.vx * cat.x + cat.vz * cat.z) / d;
        if (outward > 0) {
          cat.vx -= cat.x / d * outward;
          cat.vz -= cat.z / d * outward;
        }
      }
    }
    const support = supportTile(game, cat.x, cat.z, prevY);
    const wasGrounded = cat.grounded;
    if (support && cat.vy <= 0 && prevY >= layerY(support.layer) - 0.4 && cat.y <= layerY(support.layer)) {
      if (!wasGrounded) {
        const fallSpeed = -cat.vy;
        // 縦0.75〜0.85倍まで潰れる（落下速度比例）、150msで復帰
        cat.squashAmt = Math.min(0.25, Math.max(0.15, 0.15 + (fallSpeed - 4) * 0.012));
        cat.squashT = 0.15;
        cat.squash = cat.squashAmt;
        if (fallSpeed > 2.5)
          events.push({ type: "land", cat: cat.id, speed: fallSpeed });
        if (cat.pounced) {
          // 腹すべりの代償: 着地後0.5秒は起き上がりで操作できない
          cat.recovery = POUNCE_RECOVERY;
          events.push({ type: "recover", cat: cat.id });
        }
        cat.pounceWindup = 0;
      }
      cat.y = layerY(support.layer);
      cat.vy = 0;
      cat.grounded = true;
      cat.groundTile = support.id;
      cat.pounced = false;
      if (support.layer > (cat.maxLayer || 0)) cat.maxLayer = support.layer;
      if (support.layer > prevLayer && !wasGrounded) {
        cat.drops += support.layer - prevLayer;
        events.push({ type: "drop", cat: cat.id, layer: support.layer });
      }
      cat.layer = support.layer;
      if (support.state === "intact") {
        support.state = "cracking";
        support.crackTotal = crackDelay(game.t, game.aliveCount);
        support.crackT = support.crackTotal;
        events.push({ type: "crack", cat: cat.id, tile: support.id });
      }
    } else {
      cat.grounded = false;
      cat.groundTile = -1;
    }
    if (cat.y < layerY(LAYERS - 1) - 3.6) {
      cat.alive = false;
      cat.placement = game.aliveCount;
      cat.outAt = game.t;
      game.aliveCount--;
      randomFallPose(cat);
      game.hitstop = HITSTOP_OUT;
      // 落とした相手の集計: 直近4.5秒以内にパンチ/腹すべりを受けた
      // 相手がいたら、そのペンギンの「落とした数」に数える（自滅は数えない）。
      let koBy = -1;
      if (cat.lastHitBy >= 0 && cat.lastHitBy !== cat.id
          && game.t - cat.lastHitAt <= 4.5) {
        koBy = cat.lastHitBy;
        const scorer = game.cats[koBy];
        if (scorer) { scorer.koCount++; scorer.koVictims.push(cat.id); }
      }
      events.push({
        type: "eliminated",
        cat: cat.id,
        placement: cat.placement,
        alive: game.aliveCount,
        koBy
      });
    }
  }
  for (let i = 0;i < game.cats.length; i++) {
    for (let j = i + 1;j < game.cats.length; j++) {
      const a = game.cats[i], b = game.cats[j];
      if (!a.alive || !b.alive)
        continue;
      if (Math.abs(a.y - b.y) > 1)
        continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz), min = CAT_R * 2;
      if (d >= min || d <= 0.0001)
        continue;
      const push = (min - d) / 2, nx = dx / d, nz = dz / d;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      const aSpeed = Math.hypot(a.vx, a.vz), bSpeed = Math.hypot(b.vx, b.vz);
      const knock = (victim, attacker, dirX, dirZ) => {
        victim.vx = dirX * 8.6;
        victim.vz = dirZ * 8.6;
        victim.vy = 3.4;
        victim.grounded = false;
        victim.groundTile = -1;
        victim.stun = KNOCKDOWN_TIME;
        victim.hitFlash = HIT_FLASH_TIME;
        victim.lastHitBy = attacker.id;
        victim.lastHitAt = game.t;
        victim.knocked = true;
        victim.recovery = 0;
        victim.pounceWindup = 0;
        victim.squashAmt = 0.22;
        victim.squashT = 0.15;
        victim.squash = 0.22;
        randomFallPose(victim);
        attacker.pounced = false;
        attacker.vx *= 0.35;
        attacker.vz *= 0.35;
        // 命中ヒットストップ50msは当事者のみ
        victim.hitstop = HITSTOP_HIT;
        attacker.hitstop = HITSTOP_HIT;
        events.push({ type: "hit", cat: victim.id, by: attacker.id });
      };
      if (a.pounced && aSpeed > 5.2 && b.stun <= 0 && b.hpStun <= 0) {
        knock(b, a, nx, nz);
      } else if (b.pounced && bSpeed > 5.2 && a.stun <= 0 && a.hpStun <= 0) {
        knock(a, b, -nx, -nz);
      } else {
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          const imp = -rel * 0.62;
          a.vx -= nx * imp;
          a.vz -= nz * imp;
          b.vx += nx * imp;
          b.vz += nz * imp;
          // 強くぶつかったら当事者のみ40ms止める（押し合いの手応え）
          if (rel < -2.4 && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
            a.hitstop = HITSTOP_BUMP;
            b.hitstop = HITSTOP_BUMP;
            a.bumpCooldown = 0.35;
            b.bumpCooldown = 0.35;
            events.push({ type: "bump", cat: a.id, by: b.id });
          }
        }
      }
    }
  }
  if (game.aliveCount <= 1) {
    const winner = game.cats.find((c) => c.alive) ?? game.cats.find((c) => c.placement === 1);
    if (winner) {
      winner.placement = 1;
      winner.outAt = game.t;
      game.winner = winner.id;
      events.push({ type: "win", cat: winner.id, placement: 1, alive: 1 });
    }
    game.phase = "done";
    events.push({ type: "done" });
  } else if (game.t > TIME_LIMIT) {
    const survivors = game.cats.filter((c) => c.alive).sort((a, b) => {
      if (a.layer !== b.layer)
        return a.layer - b.layer;
      const ta = a.groundTile >= 0 ? game.tiles[a.groundTile] : undefined;
      const tb = b.groundTile >= 0 ? game.tiles[b.groundTile] : undefined;
      const na = ta ? intactNeighbors(game, ta) : 0;
      const nb = tb ? intactNeighbors(game, tb) : 0;
      return nb - na;
    });
    survivors.forEach((cat, idx) => {
      cat.placement = idx + 1;
      cat.outAt = game.t;
    });
    game.winner = survivors[0]?.id ?? null;
    if (game.winner !== null) {
      events.push({ type: "win", cat: game.winner, placement: 1, alive: game.aliveCount });
    }
    game.phase = "done";
    events.push({ type: "done" });
  }
  return events;
}

// ../../home/hatch/workspace/ts-spaces/mao-huorugaizu/client/src/game.ts
var LAYER_COLORS = [0xc48a9c, 0x6fae9c, 0x7f92b8, 0xc4935e];
var LAYER_TOP_COLORS = [0xdec0c8, 0xb5d2c6, 0xbfc9d8, 0xdfc9a4];
var LAYER_SIDE_COLORS = [0xa95f7d, 0x3f8571, 0x5d6f9e, 0xa96f3d];
var _matCache = new Map();
// Canvasテクスチャ共通仕上げ: sRGB＋最大異方性＋ミップマップ。
// これを忘れると白く洗われて「低解像度」に見える（調査結果の最優先項目）
var _maxAniso = 8;
function finishTex(tex) {
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = _maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
// 自然素材の微細な凹凸。織り目を前面に出さず、石・土・毛皮の下地として
// 使える斑点と短い繊維だけを near-white で描く。
var _fabricTex = null;
function fabricTexture() {
  if (_fabricTex) return _fabricTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 512;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#f4f1ec";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = 18 + rnd() * 72;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.52;
    g.addColorStop(0, dark ? "rgba(92,72,58,0.055)" : "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 15000; i++) {
    ctx.fillStyle = rnd() < 0.5 ? "rgba(82,64,52,0.075)" : "rgba(255,255,255,0.34)";
    ctx.fillRect(rnd() * 512, rnd() * 512, 1.35, 1.35);
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 11000; i++) {
    const x = rnd() * 512, y = rnd() * 512;
    const a = Math.PI / 2 + (rnd() - 0.5) * 0.9, len = 5 + rnd() * 13;
    ctx.strokeStyle = rnd() < 0.5 ? "rgba(82,62,48,0.10)" : "rgba(255,255,255,0.38)";
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
  _fabricTex = new THREE.CanvasTexture(cv);
  _fabricTex.wrapS = _fabricTex.wrapT = THREE.RepeatWrapping;
  _fabricTex.repeat.set(3.2, 3.2);
  finishTex(_fabricTex);
  return _fabricTex;
}
// サブサーフェス・スキャタリング: 太陽が背後にあるとき、耳・毛の縁・
// 薄い素材の輪郭が暖色に透ける。環境光そのものはHDRI環境マップが担い、
// ここでは透過成分だけを物理材質へ足す。
function addSubsurface(material, strength = 0.24, color = 0xff9a72) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey
    ? material.customProgramCacheKey() : "";
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uSssColor = { value: new THREE.Color(color) };
    shader.uniforms.uSssStrength = { value: strength };
    shader.uniforms.uSunDirW = { value: new THREE.Vector3(0.45, 0.72, 0.26).normalize() };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>",
        "#include <common>\nvarying vec3 vSunView;\nuniform vec3 uSunDirW;")
      .replace("#include <defaultnormal_vertex>",
        "#include <defaultnormal_vertex>\n" +
        "vSunView = normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>",
        "#include <common>\nuniform vec3 uSssColor;\nuniform float uSssStrength;\n" +
        "varying vec3 vSunView;")
      .replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
        "vec3 viewDirN = normalize(vViewPosition);\n" +
        "vec3 surfN = normalize(normal);\n" +
        "float fres = pow(1.0 - saturate(dot(surfN, viewDirN)), 3.0);\n" +
        "float backLight = pow(saturate(-dot(viewDirN, normalize(vSunView))), 3.0);\n" +
        "float wrapLight = pow(saturate((dot(surfN, normalize(vSunView)) + 0.65) / 1.65), 2.0);\n" +
        "totalEmissiveRadiance += uSssColor * diffuseColor.rgb * " +
        "(backLight * (0.25 + fres * 1.15) + wrapLight * 0.08) * uSssStrength;");
  };
  material.customProgramCacheKey = () => prevKey + "|sss1";
  return material;
}
function naturalMat(color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0,
    envMapIntensity: opts.envMapIntensity ?? 0.62,
    map: opts.fabric === false ? null : fabricTexture(),
    bumpMap: opts.fabric === false ? null : fabricTexture(),
    bumpScale: 0.12,
    emissive: opts.emissive ?? 0x000000,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1
  });
  return m;
}
var mat = (color, opts = {}) => {
  const key = color + "|" + (opts.emissive ?? 0) + "|" + (opts.transparent ? 1 : 0) +
    "|" + (opts.opacity ?? 1) + "|" + (opts.roughness ?? "");
  let m = _matCache.get(key);
  if (!m) {
    m = naturalMat(color, { ...opts, fabric: false });
    _matCache.set(key, m);
  }
  return m;
};
// HDRI環境光: 空・太陽・雲・地面照り返しを描いた等距円筒画像をPMREM化し、
// PBR材質の拡散・反射へ使う。外部ファイルなしで実在の空の光に寄せる。
var _environmentTex = new WeakMap();
function environmentTexture(renderer) {
  if (!renderer) return null;
  if (_environmentTex.has(renderer)) return _environmentTex.get(renderer);
  const cv = document.createElement("canvas");
  cv.width = SOFTWARE_GL ? 512 : 1024;
  cv.height = SOFTWARE_GL ? 256 : 512;
  const ctx = cv.getContext("2d");
  ctx.scale(cv.width / 1024, cv.height / 512);
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#245f9e");
  sky.addColorStop(0.34, "#6fb3dd");
  sky.addColorStop(0.5, "#dceef2");
  sky.addColorStop(0.56, "#f2d7bd");
  sky.addColorStop(0.72, "#8d9a8d");
  sky.addColorStop(1, "#4d5a52");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);
  let seed = 91;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) {
    const x = rnd() * 1024, y = 72 + rnd() * 178;
    const w = 45 + rnd() * 150, h = 8 + rnd() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, w);
    g.addColorStop(0, "rgba(255,255,255,0.34)");
    g.addColorStop(0.62, "rgba(255,246,235,0.13)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.save(); ctx.translate(x, y); ctx.scale(1, h / w);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const sunX = 690, sunY = 118;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 190);
  sunGlow.addColorStop(0, "rgba(255,255,246,1)");
  sunGlow.addColorStop(0.035, "rgba(255,238,196,0.98)");
  sunGlow.addColorStop(0.16, "rgba(255,205,145,0.42)");
  sunGlow.addColorStop(1, "rgba(255,190,130,0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = "#fffdf4";
  ctx.beginPath(); ctx.arc(sunX, sunY, 13, 0, Math.PI * 2); ctx.fill();
  const equirect = finishTex(new THREE.CanvasTexture(cv));
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  let tex = equirect;
  if (!SOFTWARE_GL) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      tex = pmrem.fromEquirectangular(equirect).texture;
      equirect.dispose();
      pmrem.dispose();
    } catch { /* equirectのまま使う */ }
  }
  _environmentTex.set(renderer, tex);
  return tex;
}
function applyEnvironment(scene, renderer, intensity = 0.72) {
  const tex = environmentTexture(renderer);
  if (!tex) return;
  scene.environment = tex;
  if ("environmentIntensity" in scene) scene.environmentIntensity = intensity;
}
// 小パーツ群を1ドローに統合（頂点カラー）。目・ひげ・縞など細部の描画数を削る
function mergeProp(o, strata = false) {
  // 背景小物はマテリアル別に分けず、頂点カラーの1メッシュに統合する
  // （浮島9ドロー→1ドロー。描画数をモバイル目安に寄せる）
  o.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
  const parts = [];
  o.traverse((n) => {
    if (!n.isMesh) return;
    parts.push({
      geo: n.geometry,
      color: n.material.color ? n.material.color.getHex() : 0xffffff,
      matrix: new THREE.Matrix4().multiplyMatrices(inv, n.matrixWorld)
    });
  });
  o.clear();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.88, metalness: 0,
    envMapIntensity: 0.48, map: fabricTexture(),
    bumpMap: fabricTexture(), bumpScale: 0.06 });
  const merged = mergePartsIndexed(parts, material, true, strata);
  o.add(merged);
  return o;
}
function mergeParts(parts, material) {
  let vTotal = 0;
  const prepared = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    vTotal += g.attributes.position.count;
    return { g, matrix: p.matrix, color: new THREE.Color(p.color) };
  });
  const pos = new Float32Array(vTotal * 3);
  const nor = new Float32Array(vTotal * 3);
  const col = new Float32Array(vTotal * 3);
  const uv = new Float32Array(vTotal * 2);
  let off = 0;
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const { g, matrix, color } of prepared) {
    nm.getNormalMatrix(matrix);
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(matrix);
      pos.set([v.x, v.y, v.z], (off + i) * 3);
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor.set([v.x, v.y, v.z], (off + i) * 3);
      col.set([color.r, color.g, color.b], (off + i) * 3);
      if (ua) uv.set([ua.getX(i), ua.getY(i)], (off + i) * 2);
    }
    off += pa.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
// 小パーツ群をインデックス保持で1ドローに統合（背景の雲・浮島の飾り用。
// 非インデックス化するmergePartsより頂点数が少なく、高セグメントでも軽い）
function mergePartsIndexed(parts, material, bakeShade = false, strata = false) {
  let vTotal = 0, iTotal = 0;
  const prepared = parts.map((p) => {
    const idx = p.geo.index;
    vTotal += p.geo.attributes.position.count;
    iTotal += idx ? idx.count : p.geo.attributes.position.count;
    return { g: p.geo, idx, matrix: p.matrix, color: new THREE.Color(p.color) };
  });
  const pos = new Float32Array(vTotal * 3);
  const nor = new Float32Array(vTotal * 3);
  const col = new Float32Array(vTotal * 3);
  const uv = new Float32Array(vTotal * 2);
  const index = new Uint32Array(iTotal);
  let off = 0, iOff = 0;
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const { g, idx, matrix, color } of prepared) {
    nm.getNormalMatrix(matrix);
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(matrix);
      pos.set([v.x, v.y, v.z], (off + i) * 3);
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor.set([v.x, v.y, v.z], (off + i) * 3);
      let cr = color.r, cg = color.g, cb = color.b;
      if (bakeShade) {
        // 法線方向で陰影を焼き込む: 上面は明るく、下面・側面は
        // 藤色寄りに沈めて、浮島の岩肌や帆の立体感を出す
        const ny = nor[(off + i) * 3 + 1];
        const up = Math.min(1, Math.max(0, ny * 0.5 + 0.5));
        let f = 0.58 + 0.46 * up * up;
        if (strata && ny < 0.25)
          f *= 0.9 + 0.1 * Math.sin(pos[(off + i) * 3 + 1] * 16.0);
        const sh = 1 - up;
        cr *= f * (1 - sh * 0.08); cg *= f * (1 - sh * 0.14); cb *= f * (1 + sh * 0.1);
      }
      col.set([cr, cg, cb], (off + i) * 3);
      if (ua) uv.set([ua.getX(i), ua.getY(i)], (off + i) * 2);
    }
    if (idx) {
      for (let i = 0; i < idx.count; i++) index[iOff + i] = off + idx.getX(i);
      iOff += idx.count;
    } else {
      for (let i = 0; i < pa.count; i++) index[iOff + i] = off + i;
      iOff += pa.count;
    }
    off += pa.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
var _naturalVertexMat = null;
function naturalVertexMat() {
  if (!_naturalVertexMat)
    _naturalVertexMat = new THREE.MeshStandardMaterial({
      color: 0xcfc8c0,
      vertexColors: true, roughness: 0.88, metalness: 0,
      envMapIntensity: 0.48, map: fabricTexture(),
      bumpMap: fabricTexture(), bumpScale: 0.05 });
  return _naturalVertexMat;
}
var _unitSphere = null;
function unitSphere() {
  if (!_unitSphere) _unitSphere = new THREE.SphereGeometry(1, 16, 11);
  return _unitSphere;
}
// 小物用の低ポリ球（花・石・目など小さいパーツはこれで十分なめらか）
var _lowSphere = null;
function lowSphere() {
  if (!_lowSphere) _lowSphere = new THREE.SphereGeometry(1, 9, 7);
  return _lowSphere;
}
var _midSphere = null;
function midSphere() {
  if (!_midSphere) _midSphere = new THREE.SphereGeometry(1, 12, 9);
  return _midSphere;
}
function partMatrix(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  return m;
}
// 縫い目: ダッシュ状の糸を InstancedMesh 1ドローで
var _stitchGeo = null;
function stitchMesh(points, color) {
  if (!_stitchGeo) _stitchGeo = new THREE.CapsuleGeometry(0.0082, 0.036, 3, 6);
  const inst = new THREE.InstancedMesh(_stitchGeo,
    new THREE.MeshBasicMaterial({ color }), points.length);
  const dummy = new THREE.Object3D();
  points.forEach((pt, i) => {
    dummy.position.copy(pt.p);
    dummy.rotation.set(pt.rx ?? 0, pt.ry ?? 0, pt.rz ?? 0);
    dummy.scale.set(1, pt.len ?? 1, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = false;
  inst.receiveShadow = false;
  return inst;
}
var _glowTex = null;
var _blobTex = null;
// 接地影専用: 中心は濃いまま平らに保ち、縁だけ短く落とす。
// グロー用テクスチャは中心から薄くなるため影が淡く浮いて見えた
function blobTexture() {
  if (_blobTex) return _blobTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.52, "rgba(255,255,255,0.94)");
  grad.addColorStop(0.78, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  _blobTex = finishTex(new THREE.CanvasTexture(cv));
  return _blobTex;
}
function glowTexture() {
  if (_glowTex) return _glowTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 126);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,244,214,0.72)");
  grad.addColorStop(0.55, "rgba(255,240,200,0.32)");
  grad.addColorStop(0.82, "rgba(255,240,200,0.1)");
  grad.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  _glowTex = finishTex(new THREE.CanvasTexture(cv));
  return _glowTex;
}
// 自分のペンギンマーカー: 金の逆三角＋白フチ＋光の柱＋グロー
function makeMarker() {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.72, 4),
    new THREE.MeshBasicMaterial({ color: 0xffb81f, depthTest: false, transparent: true, opacity: 0.958 }));
  cone.rotation.z = Math.PI;
  cone.rotation.y = Math.PI / 4;
  cone.renderOrder = 12;
  const edge = new THREE.Mesh(cone.geometry,
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, depthTest: false, transparent: true, opacity: 0.95 }));
  edge.rotation.copy(cone.rotation);
  edge.scale.setScalar(1.3);
  edge.renderOrder = 11;
  const gem = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xff5d8f, depthTest: false, transparent: true, opacity: 0.98 }));
  gem.position.y = 0.43;
  gem.renderOrder = 12;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.07, 2.3, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff3c8, transparent: true, opacity: 0.2,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  beam.position.y = -1.35;
  beam.renderOrder = 10;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xffd94d, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  glow.scale.setScalar(1.4);
  glow.renderOrder = 10;
  g.add(edge, cone, gem, beam, glow);
  g.position.y = 4.3; // 初期値。実位置は毎フレーム画面上方向へ換算する
  g.userData.beam = beam;
  g.userData.glow = glow;
  return g;
}
// 体力バー用の角丸テクスチャ（白地を色で染めて使う）
var _barTex = null;
var _barFrameTex = {};
function barFrameTexture(isLocal) {
  const key = isLocal ? "local" : "cpu";
  if (_barFrameTex[key]) return _barFrameTex[key];
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  const rr = (x, y, w, h, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  };
  // 外枠（自分は金、他は白）
  ctx.fillStyle = isLocal ? "#ffc93c" : "#ffffff";
  rr(2, 2, 252, 60, 30); ctx.fill();
  // 暗い下地
  ctx.fillStyle = "rgba(16,28,51,0.92)";
  rr(14, 13, 228, 38, 19); ctx.fill();
  // 羽パンチ3発分の目盛り
  ctx.fillStyle = "rgba(16,28,51,0.9)";
  for (const tx of [256 / 3, 512 / 3]) ctx.fillRect(tx - 3, 13, 6, 38);
  _barFrameTex[key] = finishTex(new THREE.CanvasTexture(cv));
  return _barFrameTex[key];
}
function barTexture() {
  if (_barTex) return _barTex;
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(2, 2, 252, 60, 30);
  else ctx.rect(2, 2, 252, 60);
  ctx.fill();
  _barTex = finishTex(new THREE.CanvasTexture(cv));
  return _barTex;
}
// 頭上の名前プレート: 自分は金のプレート（逆三角形の上）、相手は濃紺のプレート
var _nameplateTexCache = new Map();
function makeNameplate(text, isLocal) {
  const cacheKey = (isLocal ? "L|" : "C|") + text;
  const cached = _nameplateTexCache.get(cacheKey);
  if (cached) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cached.tex, transparent: true,
      depthWrite: false, depthTest: false }));
    sp.scale.set(cached.w, cached.h, 1);
    sp.renderOrder = isLocal ? 13 : 11;
    return sp;
  }
  const fontPx = 62;
  const font = "800 " + fontPx + "px \"M PLUS Rounded 1c\", \"Hiragino Maru Gothic ProN\", \"Hiragino Sans\", sans-serif";
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = font;
  const textW = Math.ceil(measure.measureText(text).width);
  const cv = document.createElement("canvas");
  cv.width = Math.max(170, textW + 76);
  cv.height = 112;
  const ctx = cv.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
  if (isLocal) { grad.addColorStop(0, "#fff0b8"); grad.addColorStop(1, "#ffc93c"); }
  else { grad.addColorStop(0, "rgba(43,64,105,0.92)"); grad.addColorStop(1, "rgba(22,36,64,0.92)"); }
  ctx.shadowColor = "rgba(20,30,60,0.4)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(5, 5, cv.width - 10, cv.height - 10, 46);
  else ctx.rect(5, 5, cv.width - 10, cv.height - 10);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = isLocal ? "#ffffff" : "rgba(255,255,255,0.92)";
  ctx.stroke();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isLocal ? "#6b4300" : "#ffffff";
  ctx.fillText(text, cv.width / 2, cv.height / 2 + 3);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: finishTex(new THREE.CanvasTexture(cv)), transparent: true,
    depthWrite: false, depthTest: false })); // 名前は床やペンギンに隠れても読めるように
  const maxW = isLocal ? 3.1 : 2.7;
  let h = isLocal ? 0.57 : 0.47;
  let w = h * cv.width / cv.height;
  if (w > maxW) { w = maxW; h = w * cv.height / cv.width; }
  sp.scale.set(w, h, 1);
  sp.renderOrder = isLocal ? 13 : 11;
  _nameplateTexCache.set(cacheKey, { tex: sp.material.map, w, h });
  return sp;
}
// 優勝の王冠
function makeCrown() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.28, metalness: 0.55, side: THREE.DoubleSide });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.17, 18, 1, true), gold);
  g.add(band);
  const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.035, 8, 22), gold);
  rimT.rotation.x = Math.PI / 2;
  rimT.position.y = -0.085;
  g.add(rimT);
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 6), gold);
    spike.position.set(Math.cos(a) * 0.29, 0.2, Math.sin(a) * 0.29);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8),
      new THREE.MeshBasicMaterial({ color: [0xff5d8f, 0x63d6b8, 0x8fa8f5][k % 3] }));
    tip.position.set(Math.cos(a) * 0.29, 0.36, Math.sin(a) * 0.29);
    g.add(spike, tip);
  }
  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xff5d8f }));
  jewel.position.set(0, 0, 0.33);
  jewel.scale.z = 0.55;
  g.add(jewel);
  g.visible = false;
  return g;
}
var _geoCache = new Map();
function cachedGeo(key, make) {
  let g = _geoCache.get(key);
  if (!g) { g = make(); _geoCache.set(key, g); }
  return g;
}
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const g = cachedGeo("box" + w + "," + h + "," + d, () => new THREE.BoxGeometry(w, h, d));
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function ball(r, color, x = 0, y = 0, z = 0) {
  const g = cachedGeo("ball" + r, () => new THREE.SphereGeometry(r, 20, 14));
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function cone(r, h, color, x = 0, y = 0, z = 0, seg = 20) {
  const g = cachedGeo("cone" + r + "," + h + "," + seg, () => new THREE.ConeGeometry(r, h, seg));
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
// ---- Blender造形モデル（glTF・背景小物のみ）----
// キャラクターのペンギンは手続き生成（makePenguin）で、
// 読み込み待ちなしにそのまま遊べる。
var modelTemplates = {};
var modelsSettled = false;
var catSettled = true; // ペンギンは手続き生成なので読み込み待ちなし
var onModelsReady = null;
var onPropsReady = null;
let modelsLoadStarted = false;
function startLoadModels() {
  if (modelsLoadStarted) return;
  modelsLoadStarted = true;
  if (!THREE.GLTFLoader) { modelsSettled = true; return; }
  const loader = new THREE.GLTFLoader();
  const decode = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  };
  const parseAll = async () => {
    // 背景モデルは1つずつ、フレームを空けながら解釈する
    // （全モデル同時parseでタイトル表示のメインスレッドを塞がない）
    const entries = Object.entries(window.NEKOTEN_GLB || {});
    // 解釈済みのbase64は保持しない（メモリとGC圧を下げる）
    window.NEKOTEN_GLB = null;
    for (const [key, b64] of entries) {
      try {
        const gltf = await loader.parseAsync(decode(b64), "");
        modelTemplates[key] = gltf.scene;
      } catch {}
      await new Promise((r) => window.setTimeout(r, 0));
    }
    modelsSettled = true;
    if (onPropsReady) onPropsReady();
  };
  if (window.NEKOTEN_GLB) { parseAll(); return; }
  // 背景小物はタイトル表示・操作開始を待たせない。初回転送から外し、
  // 空き時間に別ファイルとして読み込む（2回目以降はブラウザキャッシュ）
  const s = document.createElement("script");
  s.src = "assets/models.js";
  s.async = true;
  s.onload = parseAll;
  s.onerror = () => {
    modelsSettled = true;
    if (onPropsReady) onPropsReady();
  };
  document.head.appendChild(s);
}
window.__pentenLoadModels = startLoadModels;
(function scheduleModels() {
  // requestIdleCallbackは描画が忙しい端末で長く待たされるため、
  // タイマーと競争させて早い方で始める（開始は1回だけ）
  if (window.requestIdleCallback)
    window.requestIdleCallback(() => startLoadModels(), { timeout: 1600 });
  window.setTimeout(() => startLoadModels(), 900);
})();
function cleanName(name) {
  return (name || "").replace(/\.\d+$/, "");
}
function findNode(root, name) {
  let found = null;
  root.traverse((o) => {
    if (!found && cleanName(o.name) === name) found = o;
  });
  return found;
}
// glTFの標準マテリアルを場面と同じ物理材質へ寄せ、名前で色替えする。
// クローンごとに新しいマテリアルを作るので12羽が互いに干渉しない。
var _materializeCache = new Map();
function materialize(root, recolor) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      const name = cleanName(m.name);
      const cacheColor = recolor && recolor[name] !== undefined
        ? recolor[name] : (m.color ? m.color.getHex() : 0xffffff);
      const cacheKey = name + "|" + cacheColor;
      const cached = _materializeCache.get(cacheKey);
      if (cached) return cached;
      const made = makeNaturalMaterial(name, cacheColor);
      _materializeCache.set(cacheKey, made);
      return made;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}
function makeNaturalMaterial(name, color) {
  {
      const m = { color: null };
      if (name === "eye_highlight")
        return new THREE.MeshBasicMaterial({ color: 0xffffff });
      if (name === "eye_iris" || name === "eye_pupil" || name === "bell" ||
          name === "fish_gold" || name === "window")
        return new THREE.MeshStandardMaterial({
          color,
          roughness: name === "bell" || name === "fish_gold" ? 0.3 : 0.15,
          metalness: name === "bell" ? 0.45 : 0,
          emissive: name === "bell" ? 0x442a00 : 0x000000
        });
      if (name === "whisker" || name === "mouth")
        return new THREE.MeshBasicMaterial({ color });
      return naturalMat(color, { rim: 0.1, roughness: 0.84 });
  }
}
function setNodeColor(root, name, color) {
  const node = findNode(root, name);
  if (node && node.isMesh) {
    const key = "node|" + color;
    let m = _materializeCache.get(key);
    if (!m) {
      m = naturalMat(color, { rim: 0.17 });
      _materializeCache.set(key, m);
    }
    node.material = m;
  }
}
// 待機中の仕草スケジュール（羽づくろい/あくび/伸び）。
// 個体ごとに位相をずらした14秒周期で、窓の中だけ envelope(0..1) を返す。
// 羽づくろいは作者製eatクリップ（頭を下げて舐める）を使い、あくびと伸びは
// idleの上に顎・瞼・頭・尻尾の小さな加算で重ねる（骨の可動域はGLB実測内）。
function idleGesture(now, i, trait) {
  // 個体ごとに周期・位相・各仕草の長さが違う（traitはcreateGameで割当）。
  // traitなし（品種プレビュー）は従来の14秒周期。
  const period = trait?.period ?? 14;
  const phase = trait?.phase ?? i * 3.71;
  const cyc = ((now * 0.001 + phase) % period) / period; // 0..1
  const win = (a, dur) => cyc >= a && cyc < a + dur
    ? Math.sin((cyc - a) / dur * Math.PI) : 0;
  const groom = win(0.02, 0.185 * (trait?.groomMul ?? 1));
  const yawn = win(0.40, 0.12 * (trait?.yawnMul ?? 1));
  const stretch = win(0.70, 0.135 * (trait?.stretchMul ?? 1));
  if (groom > 0.02) return { kind: "groom", amt: Math.min(1, groom * 1.6) };
  if (yawn > 0.02) return { kind: "yawn", amt: yawn };
  if (stretch > 0.02) return { kind: "stretch", amt: stretch };
  return null;
}
// ---- ペンギン（手続き生成・デフォルメで作り切る）----
// 体は卵型ひとつ。黒い背中と白い腹、くちばしと足、小さな羽だけ。
// 顔は目・くちばし・頬の模様だけにして、比率で失敗する要素を持たない。
// 種類の差分は色・模様・くちばしの形・頭の飾りで付ける（性能差はなし）。
var _penguinMatCache = new Map();
function penguinMat(color, roughness = 0.52) {
  const key = color + "|" + roughness;
  let m = _penguinMatCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness, metalness: 0, envMapIntensity: 0.85
    });
    _penguinMatCache.set(key, m);
  }
  return m;
}
var _penguinBodyGeo = null;
var _penguinVertexMat = null;
function penguinBodyGeo() {
  if (_penguinBodyGeo) return _penguinBodyGeo;
  // 卵型: 下が丸く広く、上へ向けてすぼまる。頭と胴は分けず一体。
  const profile = [
    [0.012, 0.10], [0.30, 0.115], [0.47, 0.26], [0.555, 0.52],
    [0.575, 0.84], [0.545, 1.14], [0.47, 1.40], [0.365, 1.60],
    [0.225, 1.745], [0.012, 1.83]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  _penguinBodyGeo = new THREE.LatheGeometry(profile, 36);
  return _penguinBodyGeo;
}
function penguinBall(color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, rough = 0.52) {
  // 目・頬・斑点など小さいパーツは低分割球で十分なめらか（三角形削減）
  const geo = Math.max(sx, sy, sz) < 0.13 ? lowSphere() : unitSphere();
  const m = new THREE.Mesh(geo, penguinMat(color, rough));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  return m;
}
function makePenguin(i, breedIdx = 0, isLocal = false) {
  const coat = BREEDS[breedIdx] ?? BREEDS[0];
  const g = new THREE.Group();
  const bodyG = new THREE.Group();
  g.add(bodyG);
  const bodyCol = coat.body, bellyCol = coat.belly ?? 0xffffff;
  const beakCol = coat.beak ?? 0xf59a23, feetCol = coat.feet ?? beakCol;

  // 体（背中）と白い腹。腹は体の前面へ楕円を沈めて境目を作る
  const body = new THREE.Mesh(penguinBodyGeo(), penguinMat(bodyCol, 0.5));
  body.scale.set(1, 1, 0.92);
  body.castShadow = true;
  body.receiveShadow = true;
  bodyG.add(body);
  const belly = penguinBall(bellyCol, 0, 0.79, 0.295, 0.42, 0.62, 0.315, 0.06, 0, 0, 0.58);
  belly.castShadow = false;
  bodyG.add(belly);

  // 胸の帯（マゼラン2本／フンボルト・ケープ1本）
  const bandCount = coat.band ?? 0;
  for (let b = 0; b < bandCount; b++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.545 - b * 0.012, 0.038, 8, 32),
      penguinMat(bodyCol, 0.55));
    band.position.set(0, 1.02 - b * 0.13, 0.075);
    band.rotation.x = Math.PI / 2 - 0.10;
    band.scale.set(1, 0.92, 1);
    bodyG.add(band);
  }
  // 腹の斑点（ケープ）
  if (coat.spots) {
    const spots = [[-0.16, 0.62], [0.10, 0.52], [-0.05, 0.86], [0.20, 0.80],
      [-0.24, 0.94], [0.02, 0.34], [0.24, 0.40], [-0.14, 0.40]];
    for (const [sx, sy] of spots)
      bodyG.add(penguinBall(bodyCol, sx, sy,
        0.295 + 0.315 * Math.sqrt(Math.max(0, 1 - (sx / 0.42) ** 2
          - ((sy - 0.79) / 0.62) ** 2)) - 0.012,
        0.032, 0.042, 0.02, 0, 0, sx * 1.4, 0.6));
  }

  // 尾（短い三角を後ろ下へ）
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.34, -0.44);
  const tailGeo = new THREE.ConeGeometry(0.16, 0.42, 14);
  tailGeo.scale(1.25, 1, 0.42);
  const tail = new THREE.Mesh(tailGeo, penguinMat(bodyCol, 0.55));
  tail.position.set(0, -0.10, -0.13);
  tail.rotation.x = -2.25;
  tail.castShadow = true;
  tailPivot.add(tail);
  bodyG.add(tailPivot);

  // 羽（フリッパー）: 肩を軸に振る。右羽がパンチ担当
  const flippers = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.515, 1.14, 0.01);
    const wingCol = new THREE.Color(bodyCol)
      .lerp(new THREE.Color(0xffffff), 0.16).getHex();
    const wing = penguinBall(wingCol, side * 0.065, -0.34, -0.01,
      0.115, 0.42, 0.19, 0.10, 0, side * 0.10, 0.5);
    wing.castShadow = true;
    pivot.add(wing);
    pivot.rotation.z = side * 0.17;
    bodyG.add(pivot);
    flippers.push(pivot);
  }

  // 足: オレンジの楕円＋指の溝。左右交互に持ち上がる
  const feet = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.205, 0.10, 0.03);
    const foot = penguinBall(feetCol, 0, -0.035, 0.15,
      0.165, 0.065, 0.285, 0, side * 0.10, 0, 0.55);
    foot.castShadow = true;
    pivot.add(foot);
    const grooveCol = new THREE.Color(feetCol)
      .multiplyScalar(0.72).getHex();
    for (const gx of [-0.055, 0.055])
      pivot.add(penguinBall(grooveCol, gx, 0.012, 0.335,
        0.013, 0.02, 0.085, 0.25, 0, 0, 0.6));
    bodyG.add(pivot);
    feet.push(pivot);
  }

  // 顔まわり（headGは小さな傾き用。顔の部品だけが付いてくる）
  const headG = new THREE.Group();
  headG.position.set(0, 1.34, 0);
  bodyG.add(headG);
  const HY = (y) => y - 1.34;
  if (coat.face) // 白い顔（ヒゲ・キガシラ・ヒナ）
    headG.add(penguinBall(coat.face, 0, HY(1.45), 0.245,
      0.35, 0.34, 0.275, 0.05, 0, 0, 0.58));
  if (coat.headBand) // ジェンツーの白い頭帯
    headG.add(penguinBall(0xffffff, 0, HY(1.665), 0.10,
      0.385, 0.155, 0.335, -0.28, 0, 0, 0.58));
  if (coat.cheek) // コウテイのオレンジ頬
    for (const side of [-1, 1])
      headG.add(penguinBall(coat.cheek, side * 0.285, HY(1.375), 0.29,
        0.12, 0.20, 0.11, 0.1, side * 0.5, side * -0.25, 0.58));
  if (coat.chinStrap) { // ヒゲの顎ひも
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.375, 0.021, 8, 32),
      penguinMat(bodyCol, 0.55));
    strap.position.set(0, HY(1.44), 0.06);
    strap.rotation.x = Math.PI / 2 - 0.62;
    strap.scale.set(1, 0.94, 1);
    headG.add(strap);
  }
  if (coat.crest) // イワトビの黄色い冠羽
    for (const side of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const spikeGeo = new THREE.ConeGeometry(0.034, 0.46 - k * 0.04, 8);
        const spike = new THREE.Mesh(spikeGeo, penguinMat(0xffc93c, 0.5));
        spike.position.set(side * (0.18 + k * 0.035), HY(1.62 - k * 0.025), 0.30 - k * 0.02);
        spike.rotation.set(-0.25 - k * 0.06, 0, -side * (0.95 + k * 0.16));
        headG.add(spike);
      }

  // 目: 黒いビーズ＋小さなキャッチライト。スタン時は×に替える
  const eyes = [], xEyes = [];
  for (const side of [-1, 1]) {
    if (coat.eyeRing)
      headG.add(penguinBall(coat.eyeRing, side * 0.165, HY(1.525), 0.405,
        0.088, 0.088, 0.045, 0, side * 0.35, 0, 0.58));
    const eye = new THREE.Group();
    eye.position.set(side * 0.165, HY(1.525), 0.435);
    const bead = penguinBall(coat.eye ?? 0x1c2129, 0, 0, 0,
      0.062, 0.068, 0.05, 0, 0, 0, 0.28);
    const glint = penguinBall(0xffffff, 0.020, 0.025, 0.042,
      0.019, 0.019, 0.011, 0, 0, 0, 0.2);
    eye.add(bead, glint);
    headG.add(eye);
    eyes.push(eye);
    const xEye = new THREE.Group();
    xEye.position.copy(eye.position);
    xEye.position.z += 0.012;
    for (const rz of [0.78, -0.78]) {
      const bar = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.017, 0.095, 3, 8),
        penguinMat(0xff5d8f, 0.5));
      bar.rotation.z = rz;
      xEye.add(bar);
    }
    xEye.visible = false;
    headG.add(xEye);
    xEyes.push(xEye);
  }

  // くちばし: 上は三角錐を潰して前下へ、下は小さく開く
  const beakLen = coat.beakLen ?? 1, beakW = coat.beakW ?? 1;
  const upperGeo = new THREE.ConeGeometry(0.118 * beakW, 0.43 * beakLen, 18);
  upperGeo.scale(1, 1, 0.58);
  const upperBeak = new THREE.Mesh(upperGeo, penguinMat(beakCol, 0.42));
  upperBeak.position.set(0, HY(1.415), 0.515);
  upperBeak.rotation.x = Math.PI / 2 + 0.16;
  upperBeak.castShadow = true;
  headG.add(upperBeak);
  const lowerPivot = new THREE.Group();
  lowerPivot.position.set(0, HY(1.375), 0.40);
  const lowerGeo = new THREE.ConeGeometry(0.09 * beakW, 0.31 * beakLen, 14);
  lowerGeo.scale(1, 1, 0.5);
  const lowerBeak = new THREE.Mesh(lowerGeo,
    penguinMat(coat.beakLower ?? beakCol, 0.45));
  lowerBeak.position.set(0, -0.012, 0.115 * beakLen);
  lowerBeak.rotation.x = Math.PI / 2 + 0.10;
  lowerPivot.add(lowerBeak);
  headG.add(lowerPivot);
  // 驚いたときの丸い口（くちばしの下の小さな暗色）
  const mouthO = penguinBall(0x5b2d20, 0, HY(1.335), 0.435,
    0.045, 0.055, 0.03, 0, 0, 0, 0.6);
  mouthO.visible = false;
  headG.add(mouthO);
  // 頬の赤み（全種うっすら。白い腹と黒い背中の境を柔らかくする）
  for (const side of [-1, 1])
    headG.add(penguinBall(0xffb3a7, side * 0.27, HY(1.36), 0.345,
      0.075, 0.05, 0.035, 0, side * 0.6, 0, 0.65));

  // 頭の飾り（帽子・マフラー・リボン）
  const acc = coat.accessory, accCol = coat.accColor ?? 0xff5d8f;
  if (acc === "scarf") {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.095, 10, 32), penguinMat(accCol, 0.7));
    ring.position.set(0, 1.235, 0.01);
    ring.rotation.x = Math.PI / 2 - 0.08;
    ring.scale.set(1, 0.92, 1);
    ring.castShadow = true;
    const drape = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.085, 0.30, 5, 12), penguinMat(accCol, 0.7));
    drape.position.set(0.20, 1.00, 0.52);
    drape.rotation.set(0.12, 0, -0.14);
    drape.scale.set(1, 1, 0.55);
    drape.castShadow = true;
    bodyG.add(ring, drape);
  } else if (acc === "cap") {
    const cap = new THREE.Group();
    cap.position.set(0.03, HY(1.74), 0.02);
    cap.rotation.set(-0.10, 0, 0.10);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.335, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      penguinMat(accCol, 0.6));
    dome.scale.set(1, 0.72, 0.94);
    dome.castShadow = true;
    const brim = penguinBall(accCol, 0, 0.005, 0.36,
      0.24, 0.035, 0.20, 0.10, 0, 0, 0.6);
    const button = penguinBall(0xffffff, 0, 0.245, 0, 0.05, 0.04, 0.05, 0, 0, 0, 0.6);
    cap.add(dome, brim, button);
    headG.add(cap);
  } else if (acc === "knit") {
    const hat = new THREE.Group();
    hat.position.set(-0.02, HY(1.695), 0.01);
    hat.rotation.z = -0.08;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.365, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      penguinMat(accCol, 0.78));
    dome.scale.set(1, 1.0, 0.94);
    dome.castShadow = true;
    const brim = new THREE.Mesh(
      new THREE.TorusGeometry(0.335, 0.055, 8, 28), penguinMat(0xffffff, 0.78));
    brim.rotation.x = Math.PI / 2;
    brim.scale.set(1, 0.94, 1);
    const pom = penguinBall(0xffffff, 0, 0.375, 0, 0.095, 0.095, 0.095, 0, 0, 0, 0.85);
    hat.add(dome, brim, pom);
    headG.add(hat);
  } else if (acc === "bow") {
    const bow = new THREE.Group();
    bow.position.set(0.27, HY(1.68), 0.24);
    bow.rotation.set(-0.2, 0.5, 0.25);
    for (const side of [-1, 1]) {
      const loopGeo = new THREE.ConeGeometry(0.085, 0.20, 12);
      loopGeo.scale(1, 1, 0.45);
      const loop = new THREE.Mesh(loopGeo, penguinMat(accCol, 0.6));
      loop.position.x = side * 0.095;
      loop.rotation.z = side * Math.PI / 2;
      bow.add(loop);
    }
    bow.add(penguinBall(0xffffff, 0, 0, 0.02, 0.045, 0.045, 0.04, 0, 0, 0, 0.6));
    headG.add(bow);
  }

  // 動かないパーツ（体・腹・帯・顔・くちばし上・飾り）は頂点カラーの
  // 1メッシュへ統合し、12羽＋巨大ペンギンの描画コールを大きく減らす。
  // 羽・足・尾・目・下くちばしなど動く部品はそのまま残す。
  {
    if (!_penguinVertexMat)
      _penguinVertexMat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.55, metalness: 0,
        envMapIntensity: 0.85 });
    const animated = new Set([...eyes, ...xEyes, lowerPivot]);
    const mergeStatic = (parent) => {
      const parts = [], remove = [];
      for (const child of [...parent.children]) {
        if (child.isMesh) {
          child.updateMatrix();
          parts.push({ geo: child.geometry,
            color: child.material.color.getHex(), matrix: child.matrix });
          remove.push(child);
        } else if (child.isGroup && !animated.has(child)
            && parent === headG) {
          // 帽子・リボンなど静的な飾りグループをほどいて統合する
          child.updateMatrix();
          for (const m of child.children) {
            if (!m.isMesh) continue;
            m.updateMatrix();
            parts.push({ geo: m.geometry,
              color: m.material.color.getHex(),
              matrix: new THREE.Matrix4().multiplyMatrices(
                child.matrix, m.matrix) });
          }
          remove.push(child);
        }
      }
      if (parts.length < 2) return;
      for (const r of remove) parent.remove(r);
      const merged = mergePartsIndexed(parts, _penguinVertexMat);
      merged.castShadow = true;
      merged.receiveShadow = parent === bodyG;
      parent.add(merged);
    };
    mergeStatic(bodyG);
    mergeStatic(headG);
    // 足（本体＋指の溝）と目（ビーズ＋キャッチライト）も各1メッシュへ
    const mergePivot = (pivot, cast) => {
      const parts = [];
      for (const m of pivot.children) {
        if (!m.isMesh) continue;
        m.updateMatrix();
        parts.push({ geo: m.geometry,
          color: m.material.color.getHex(), matrix: m.matrix });
      }
      if (parts.length < 2) return;
      pivot.clear();
      const merged = mergePartsIndexed(parts, _penguinVertexMat);
      merged.castShadow = cast;
      pivot.add(merged);
    };
    for (const foot of feet) mergePivot(foot, true);
    for (const eye of eyes) mergePivot(eye, false);
  }

  let marker;
  if (isLocal) {
    marker = makeMarker();
    g.add(marker);
  }
  const crown = makeCrown();
  crown.position.set(0, 1.88, 0);
  crown.rotation.z = 0.13;
  crown.scale.setScalar(1.25);
  bodyG.add(crown);
  const baseScale = coat.scale ?? 1;
  bodyG.scale.setScalar(baseScale);
  g.userData = {
    bodyG, headG, ears: [], eyes, lids: [], mouthO, tongue: null,
    legs: [flippers[0], flippers[1], feet[0], feet[1]],
    tailSegs: [tailPivot], marker, crown, baseScale, baseY: 0,
    earX: 0, tailBaseX: 0, breedIdx, isPenguin: true,
    flippers, feet, xEyes, lowerBeak: lowerPivot,
    eyeBaseScaleX: 1, eyeBaseScaleY: 1,
    spriteEffW: 1.18 * baseScale, spriteEffH: 1.86 * baseScale,
    spriteH: 1.86, scaleXZ: 1, scaleZ: 1
  };
  return g;
}
// ペンギンの動き: よちよち歩き（左右の揺れ＋足の交互）、羽パンチ、
// 落下のばたつき、スタンの×目とふらつき、優勝の両羽上げ。
// 共通アニメーションの後で上書きする（bodyGの回転・位置は毎フレーム
// 共通側が設定し直すので、ここでは加算してよい）。
function animatePenguin(u, a) {
  const { now, i, ph, running, falling, stunned, winnerPose,
    punchSwing, punchWind, scared, hit, grounded } = a;
  const runBlend = u.runBlend ?? 0;
  const gesture = u.gesture;
  const gAmt = gesture ? gesture.amt : 0;
  // よちよち: 体を左右へ大きく揺らし、進む足と反対へ傾ける
  if (running) {
    u.bodyG.rotation.z += Math.sin(ph) * 0.16 * runBlend;
    u.bodyG.position.y += Math.abs(Math.cos(ph)) * 0.055 * runBlend;
    u.bodyG.rotation.x += 0.05 * runBlend;
  }
  if (winnerPose) {
    u.bodyG.rotation.z += Math.sin(now * 0.0075) * 0.10;
    u.bodyG.position.y += Math.abs(Math.sin(now * 0.0075)) * 0.10;
  }
  if (stunned) u.bodyG.rotation.z += Math.sin(now * 0.006 + i) * 0.10;
  // 足: 交互に持ち上げて前へ出す。静止時はそろえる
  u.feet.forEach((foot, fi) => {
    const fph = ph + fi * Math.PI;
    if (falling) {
      foot.rotation.x = Math.sin(now * 0.024 + fi * 2.4 + i) * 0.7 - 0.2;
      foot.position.y = 0.10 + Math.max(0, Math.sin(now * 0.024 + fi * 2.4)) * 0.05;
    } else if (!grounded) {
      foot.rotation.x = 0.55; // 跳躍では足を後ろへ伸ばす
      foot.position.y = 0.08;
    } else if (winnerPose) {
      foot.rotation.x = Math.sin(now * 0.015 + fi * Math.PI) * 0.35;
      foot.position.y = 0.10 + Math.max(0, Math.sin(now * 0.015 + fi * Math.PI)) * 0.07;
    } else {
      foot.rotation.x = Math.sin(fph) * 0.52 * runBlend;
      foot.position.y = 0.10
        + Math.max(0, Math.cos(fph)) * 0.10 * runBlend;
    }
  });
  // 羽: 状態で姿勢が決まる。右羽（index1）がパンチ担当
  u.flippers.forEach((flip, fi) => {
    const side = fi === 0 ? -1 : 1;
    let rz = side * 0.17, rx = 0.04;
    if (winnerPose) {
      rz = side * (2.45 + Math.sin(now * 0.011 + fi * Math.PI) * 0.35);
      rx = -0.15;
    } else if (falling) {
      rz = side * (0.95 + Math.sin(now * 0.030 + i) * 0.55);
      rx = -0.35 + Math.sin(now * 0.030 + i) * 0.2;
    } else if (!grounded) {
      rz = side * 0.85;
      rx = -0.55;
    } else if (stunned) {
      rz = side * 0.05;
      rx = 0.22 + Math.sin(now * 0.007 + fi * 2) * 0.08;
    } else if (running) {
      rz = side * (0.38 + Math.sin(ph + fi * Math.PI) * 0.10) * runBlend
        + side * 0.17 * (1 - runBlend);
      rx = Math.sin(ph + fi * Math.PI) * 0.55 * runBlend;
    } else if (gesture?.kind === "stretch") {
      rz = side * (0.17 + gAmt * 2.1);
      rx = -0.2 * gAmt;
    } else if (gesture?.kind === "groom" && fi === 1) {
      rz = 0.17 + gAmt * 1.85; // 右羽を頬へ
      rx = -0.5 * gAmt;
    } else {
      rz = side * (0.17 + Math.sin(now * 0.0022 + i * 1.7 + fi * 2.4) * 0.045);
      rx = Math.sin(now * 0.0018 + i + fi) * 0.05;
    }
    if (fi === 1 && (punchSwing > 0 || punchWind > 0)) {
      rx = punchWind * 0.75 - punchSwing * 2.25;
      rz = 0.17 + punchWind * 0.55 - punchSwing * 0.30;
    }
    flip.rotation.z = rz;
    flip.rotation.x = rx;
  });
  // スタンは×目、通常はビーズ目（瞬きは共通側）
  const showX = stunned && !winnerPose;
  u.xEyes.forEach((x) => { x.visible = showX; });
  u.eyes.forEach((e) => { e.visible = !showX; });
  // くちばしの下側: 優勝・驚き・あくびで開く
  const open = winnerPose ? 0.38 + Math.sin(now * 0.011) * 0.14
    : scared || hit ? 0.30
    : gesture?.kind === "yawn" ? gAmt * 0.42 : 0;
  u.lowerBeak.rotation.x = open;
  if (gesture?.kind === "groom" && u.headG)
    u.headG.rotation.z += gAmt * 0.22;
}
function makeCat(i, breedIdx = 0, isLocal = false, detail = true) {
  return makePenguin(i, breedIdx, isLocal);
}
// 六角形の輪郭に沿った回転体風ジオメトリ。profile=[[半径倍率,y],...] を
// 下から上へ積み、法線を滑らかにして「クッションの膨らみ」にする。
// capTop=true で上面をドーム状に閉じ、平面UV（足あとテクスチャ用）を張る。
function hexProfileGeometry(radius, profile, capTop = false, dome = 0, seg = 0, capRing = true) {
  // 周方向を分割し、角を丸めた六角形（クッションの膨らみ）にする。
  // 辺の中央は少し膨らみ、角はなめらかに回る（タイル数が多いので
  // 分割数は見た目と頂点数のバランスで18、ソフトウェア描画では12）
  const SEG = seg || (SOFTWARE_GL ? 12 : 18);
  const positions = [], uvs = [], indices = [];
  const ringStart = [];
  const ringPoint = (rf, y, k, shrink = 1) => {
    const a = k / SEG * Math.PI * 2;
    const sector = ((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3);
    const hexR = Math.cos(Math.PI / 6) / Math.cos(sector - Math.PI / 6);
    const rr = radius * rf * shrink * (0.235 + 0.765 * hexR);
    return [Math.sin(a) * rr, y, Math.cos(a) * rr];
  };
  const addRing = (rf, y, shrink = 1) => {
    ringStart.push(positions.length / 3);
    for (let k = 0; k < SEG; k++) {
      const [x, yy, z] = ringPoint(rf, y, k, shrink);
      positions.push(x, yy, z);
      uvs.push(0.5 + x / (radius * 2.1), 0.5 + z / (radius * 2.1));
    }
  };
  const stitch = (ri, flip = false) => {
    for (let k = 0; k < SEG; k++) {
      const k2 = (k + 1) % SEG;
      const a = ringStart[ri] + k, b = ringStart[ri] + k2;
      const c = ringStart[ri + 1] + k, d = ringStart[ri + 1] + k2;
      if (flip) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  };
  profile.forEach(([rf, y]) => addRing(rf, y));
  for (let ri = 0; ri < profile.length - 1; ri++) stitch(ri);
  if (capTop) {
    const [topRf, topY] = profile[profile.length - 1];
    // 上面ドームを中間リングでなめらかに閉じる
    const capBase = ringStart.length - 1;
    for (const shrink of capRing ? [0.52] : []) {
      addRing(topRf, topY + dome * (1 - shrink * shrink), shrink);
      stitch(ringStart.length - 2);
    }
    const centerIdx = positions.length / 3;
    positions.push(0, topY + dome, 0);
    uvs.push(0.5, 0.5);
    const last = ringStart[ringStart.length - 1];
    for (let k = 0; k < SEG; k++)
      indices.push(last + k, last + (k + 1) % SEG, centerIdx);
    void capBase;
    // 底面も閉じる（落下中に裏が見える）
    const [botRf, botY] = profile[0];
    const botCenter = positions.length / 3;
    positions.push(0, botY - 0.03, 0);
    uvs.push(0.5, 0.5);
    void botRf;
    for (let k = 0; k < SEG; k++)
      indices.push(ringStart[0] + k, botCenter, ringStart[0] + (k + 1) % SEG);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
// 雲スプライト用テクスチャ: 1024x512で3種描く。塊ごとの陰影・上面の
// ハイライト弧・下面の藤色の影まで描き込み、大きく引き伸ばしても
// 輪郭と立体感がぼやけないようにする
var _cloudTexes = null;
function cloudTextures() {
  if (_cloudTexes) return _cloudTexes;
  _cloudTexes = [31, 733, 2917].map((seed0) => {
    const cv = document.createElement("canvas");
    cv.width = SOFTWARE_GL ? 512 : 1024;
    cv.height = SOFTWARE_GL ? 256 : 512;
    const ctx = cv.getContext("2d");
    if (SOFTWARE_GL) ctx.scale(0.5, 0.5);
    let seed = seed0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // 塊の配置: 下段の大きな塊＋上段の盛り上がり＋小さな子雲
    const puffs = [];
    const baseN = 9;
    for (let i = 0; i < baseN; i++) {
      const t = i / (baseN - 1);
      const lift = Math.sin(t * Math.PI);
      puffs.push({ x: 120 + t * 784 + (rnd() - 0.5) * 44,
        y: 336 - lift * 66 + (rnd() - 0.5) * 22,
        r: 88 + lift * 74 + rnd() * 30 });
    }
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const lift = Math.sin(t * Math.PI);
      puffs.push({ x: 210 + t * 604 + (rnd() - 0.5) * 52,
        y: 268 - lift * 96 + (rnd() - 0.5) * 26,
        r: 62 + lift * 62 + rnd() * 26 });
    }
    for (let i = 0; i < 10; i++) {
      const t = rnd();
      puffs.push({ x: 140 + t * 744, y: 300 - Math.sin(t * Math.PI) * 120 + (rnd() - 0.5) * 60,
        r: 30 + rnd() * 38 });
    }
    const puffFill = (x, y, r, inner, mid, outer) => {
      const g = ctx.createRadialGradient(x - r * 0.22, y - r * 0.34, r * 0.08, x, y, r);
      g.addColorStop(0, inner);
      g.addColorStop(0.62, mid);
      g.addColorStop(0.88, outer);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    };
    // 1) 下面の影（藤〜桃）を少し下げて敷く
    for (const pf of puffs)
      puffFill(pf.x, pf.y + pf.r * 0.34, pf.r * 1.02,
        "rgba(148,138,222,0.95)", "rgba(176,164,236,0.72)", "rgba(214,196,246,0.3)");
    // 2) 本体（白〜薄青）
    for (const pf of puffs)
      puffFill(pf.x, pf.y, pf.r,
        "rgba(255,255,255,0.99)", "rgba(238,246,255,0.95)", "rgba(196,218,250,0.55)");
    // 3) 塊ごとの上面ハイライトと右側の暖色リム
    ctx.lineCap = "round";
    for (const pf of puffs) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = Math.max(3, pf.r * 0.09);
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r * 0.78, Math.PI * 1.12, Math.PI * 1.72);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,214,228,0.55)";
      ctx.lineWidth = Math.max(2, pf.r * 0.06);
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r * 0.84, Math.PI * 1.72, Math.PI * 2.02);
      ctx.stroke();
      // 塊の境目の柔らかい影
      ctx.strokeStyle = "rgba(120,128,205,0.5)";
      ctx.lineWidth = Math.max(2, pf.r * 0.07);
      ctx.beginPath();
      ctx.arc(pf.x, pf.y + pf.r * 0.1, pf.r * 0.8, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
    }
    // 4) 底を平らに切り取り、切り口に桃色を残す
    ctx.globalCompositeOperation = "destination-out";
    const cut = ctx.createLinearGradient(0, 392, 0, 452);
    cut.addColorStop(0, "rgba(0,0,0,0)");
    cut.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = cut;
    ctx.fillRect(0, 392, 1024, 120);
    ctx.globalCompositeOperation = "source-atop";
    const warm = ctx.createLinearGradient(0, 300, 0, 440);
    warm.addColorStop(0, "rgba(255,196,222,0)");
    warm.addColorStop(1, "rgba(255,150,198,0.55)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 300, 1024, 140);
    const sunSide = ctx.createLinearGradient(560, 0, 1024, 0);
    sunSide.addColorStop(0, "rgba(255,226,178,0)");
    sunSide.addColorStop(1, "rgba(255,226,178,0.3)");
    ctx.fillStyle = sunSide;
    ctx.fillRect(0, 0, 1024, 512);
    ctx.globalCompositeOperation = "source-over";
    const tex = finishTex(new THREE.CanvasTexture(cv));
    return tex;
  });
  return _cloudTexes;
}
function cloudTexture() { return cloudTextures()[0]; }
// 星型パーティクル用テクスチャ
var _starTex = null;
function starTexture() {
  if (_starTex) return _starTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 192;
  const ctx = cv.getContext("2d");
  ctx.translate(96, 96);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 62);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.5, "rgba(255,240,200,0.4)");
  g.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, 7); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 - Math.PI / 2;
    const r = k % 2 ? 24 : 86;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  _starTex = finishTex(new THREE.CanvasTexture(cv));
  return _starTex;
}
// 花びらテクスチャ（漂う桜の花びら用）
var _petalTex = null;
function petalTexture() {
  if (_petalTex) return _petalTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  ctx.translate(64, 64);
  ctx.rotate(-0.6);
  const g = ctx.createLinearGradient(0, -52, 0, 52);
  g.addColorStop(0, "#fff0f6");
  g.addColorStop(0.55, "#ffc2da");
  g.addColorStop(1, "#ff8fb5");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 52);
  ctx.bezierCurveTo(-40, 26, -38, -30, -12, -48);
  ctx.quadraticCurveTo(0, -36, 12, -48);
  ctx.bezierCurveTo(38, -30, 40, 26, 0, 52);
  ctx.fill();
  ctx.strokeStyle = "rgba(214,90,140,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 46); ctx.quadraticCurveTo(3, 0, 0, -34); ctx.stroke();
  _petalTex = finishTex(new THREE.CanvasTexture(cv));
  return _petalTex;
}
// 遠くの鳥のシルエット（かもめ型）
var _birdTex = null;
function birdSilhouetteTexture() {
  if (_birdTex) return _birdTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d");
  ctx.translate(0, 64);
  ctx.strokeStyle = "rgba(58,84,140,0.92)";
  ctx.lineCap = "round";
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(14, 84);
  ctx.quadraticCurveTo(66, 30, 124, 66);
  ctx.quadraticCurveTo(182, 30, 242, 84);
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.strokeStyle = "rgba(58,84,140,0.55)";
  ctx.beginPath();
  ctx.moveTo(30, 96);
  ctx.quadraticCurveTo(76, 52, 124, 80);
  ctx.quadraticCurveTo(172, 52, 226, 96);
  ctx.stroke();
  _birdTex = finishTex(new THREE.CanvasTexture(cv));
  return _birdTex;
}
// 泡テクスチャ（金の魚の泡の軌跡）
var _bubbleTex = null;
function bubbleTexture() {
  if (_bubbleTex) return _bubbleTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(48, 44, 4, 64, 64, 56);
  g.addColorStop(0, "rgba(255,255,255,0.1)");
  g.addColorStop(0.78, "rgba(210,240,255,0.14)");
  g.addColorStop(0.95, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(64, 64, 56, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath(); ctx.ellipse(44, 40, 13, 8, -0.7, 0, 7); ctx.fill();
  _bubbleTex = finishTex(new THREE.CanvasTexture(cv));
  return _bubbleTex;
}
// 滝テクスチャ（縦縞を流してアニメーション）
var _waterfallTex = null;
function waterfallTexture() {
  if (_waterfallTex) return _waterfallTex;
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 512;
  const ctx = cv.getContext("2d");
  let seed = 53;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = ctx.createLinearGradient(0, 0, 256, 0);
  base.addColorStop(0, "rgba(160,224,250,0)");
  base.addColorStop(0.18, "rgba(170,230,252,0.55)");
  base.addColorStop(0.5, "rgba(225,248,255,0.8)");
  base.addColorStop(0.82, "rgba(170,230,252,0.55)");
  base.addColorStop(1, "rgba(160,224,250,0)");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);
  ctx.lineCap = "round";
  for (let i = 0; i < 90; i++) {
    const x = 18 + rnd() * 220;
    const y = rnd() * 512, len = 40 + rnd() * 130;
    ctx.strokeStyle = "rgba(255,255,255," + (0.35 + rnd() * 0.55) + ")";
    ctx.lineWidth = 1.6 + rnd() * 3.4;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 8, y + len / 2, x, y + len);
    ctx.stroke();
    // 上下に折り返して継ぎ目をなくす
    ctx.beginPath(); ctx.moveTo(x, y - 512);
    ctx.quadraticCurveTo(x, y - 512 + len / 2, x, y - 512 + len);
    ctx.stroke();
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = "rgba(255,255,255," + (0.3 + rnd() * 0.6) + ")";
    ctx.beginPath();
    ctx.arc(14 + rnd() * 228, rnd() * 512, 1 + rnd() * 2.6, 0, 7);
    ctx.fill();
  }
  _waterfallTex = finishTex(new THREE.CanvasTexture(cv));
  _waterfallTex.wrapS = _waterfallTex.wrapT = THREE.RepeatWrapping;
  _waterfallTex.repeat.set(1, 2);
  return _waterfallTex;
}
// 遠景の浮島群（1メッシュに統合）。家・灯台・木まで入れて奥行きを作る
function makeFarIslands() {
  const parts = [];
  const coneGeo = cachedGeo("farRock", () => new THREE.ConeGeometry(1, 1.7, 9));
  const discGeo = cachedGeo("farTop", () => new THREE.CylinderGeometry(1, 0.82, 0.24, 24));
  const trunkGeo = cachedGeo("farTrunk", () => new THREE.CylinderGeometry(0.09, 0.13, 0.7, 8));
  const boxGeo = cachedGeo("farBox", () => new THREE.BoxGeometry(1, 1, 1));
  const roofGeo = cachedGeo("farRoof", () => new THREE.ConeGeometry(1, 1, 4));
  // 試合画角（上部1/3の帯）に入る北側を主役に、残りは
  // タイトル周回・横画面・下層で見える位置へ散らす
  const spots = [
    [-40, -38, -134, 13, 1], [38, -42, -146, 15, 0], [-6, -52, -162, 16, 2],
    [-72, -30, -118, 12, 0], [76, -34, -124, 13, 2], [118, -26, -84, 12, 1],
    [-122, -36, -70, 14, 2], [52, -58, -150, 14, 1], [-96, -56, -108, 12, 0],
    [150, -30, 30, 12, 0], [-148, -44, 44, 14, 1], [10, -66, -178, 15, 0]
  ];
  const leafCols = [0x2fae57, 0xff7fb0, 0x3ecf8a, 0xff9ec4];
  spots.forEach(([x, y, z, s, kind], i) => {
    parts.push({ geo: coneGeo, color: i % 2 ? 0x8a5a40 : 0x75587e,
      matrix: partMatrix(x, y - s * 0.72, z, s * 0.92, s * 0.85, s * 0.92, Math.PI, i * 0.7, 0) });
    parts.push({ geo: discGeo, color: 0x35a85c,
      matrix: partMatrix(x, y, z, s, s, s) });
    parts.push({ geo: discGeo, color: 0x63d67c,
      matrix: partMatrix(x, y + s * 0.1, z, s * 0.86, s * 0.5, s * 0.86) });
    // 木
    const tx = x - s * 0.34, tz = z - s * 0.2;
    parts.push({ geo: trunkGeo, color: 0x8a5a3a,
      matrix: partMatrix(tx, y + s * 0.42, tz, s, s, s) });
    parts.push({ geo: midSphere(), color: leafCols[i % 4],
      matrix: partMatrix(tx, y + s * 0.95, tz, s * 0.42, s * 0.38, s * 0.42) });
    parts.push({ geo: midSphere(), color: leafCols[(i + 1) % 4],
      matrix: partMatrix(tx + s * 0.3, y + s * 0.72, tz + s * 0.14, s * 0.28, s * 0.25, s * 0.28) });
    if (kind === 0) { // 家
      const hx = x + s * 0.36, hz = z + s * 0.24;
      parts.push({ geo: boxGeo, color: 0xfff3e0,
        matrix: partMatrix(hx, y + s * 0.36, hz, s * 0.5, s * 0.42, s * 0.44, 0, i * 0.8, 0) });
      parts.push({ geo: roofGeo, color: 0xf23d5e,
        matrix: partMatrix(hx, y + s * 0.74, hz, s * 0.46, s * 0.36, s * 0.46, 0, i * 0.8 + Math.PI / 4, 0) });
    } else if (kind === 1) { // 灯台
      const hx = x + s * 0.3, hz = z + s * 0.18;
      for (let k = 0; k < 4; k++)
        parts.push({ geo: discGeo, color: k % 2 ? 0xff5d8f : 0xffffff,
          matrix: partMatrix(hx, y + s * (0.24 + k * 0.2), hz, s * 0.17, s * 0.85, s * 0.17) });
      parts.push({ geo: midSphere(), color: 0xffe9a8,
        matrix: partMatrix(hx, y + s * 1.12, hz, s * 0.13, s * 0.13, s * 0.13) });
      parts.push({ geo: roofGeo, color: 0xd94f6b,
        matrix: partMatrix(hx, y + s * 1.32, hz, s * 0.2, s * 0.22, s * 0.2) });
    } else { // 足あとの塔
      const hx = x + s * 0.32, hz = z + s * 0.2;
      parts.push({ geo: discGeo, color: 0xffe8d6,
        matrix: partMatrix(hx, y + s * 0.5, hz, s * 0.3, s * 4.2, s * 0.3) });
      parts.push({ geo: roofGeo, color: 0x7a9fe8,
        matrix: partMatrix(hx, y + s * 1.18, hz, s * 0.42, s * 0.5, s * 0.42) });
      parts.push({ geo: midSphere(), color: 0xffc93c,
        matrix: partMatrix(hx, y + s * 1.52, hz, s * 0.09, s * 0.09, s * 0.09) });
    }
  });
  const mesh = mergePartsIndexed(parts, naturalVertexMat(), true, true);
  mesh.frustumCulled = false;
  return mesh;
}
// 三角旗のガーランド（2点間をたるませて張る）
function makeBunting(a, b, sag = 2.4) {
  const group = new THREE.Group();
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.03, 5),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
  group.add(rope);
  const cols = [0xff5d8f, 0xffc93c, 0x63d6b8, 0x8fa8f5, 0xff8fb5, 0xffffff];
  const pos = [], col = [], nor = [];
  const c = new THREE.Color();
  const N = 13;
  for (let i = 0; i < N; i++) {
    const t0 = (i + 0.12) / N, t1 = (i + 0.88) / N;
    const p0 = curve.getPoint(t0), p1 = curve.getPoint(t1);
    const apex = p0.clone().lerp(p1, 0.5); apex.y -= 0.72;
    pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, apex.x, apex.y, apex.z);
    c.set(cols[i % cols.length]);
    for (let k = 0; k < 3; k++) { col.push(c.r, c.g, c.b); nor.push(0, 0, 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  const flags = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide }));
  group.add(flags);
  return group;
}
// 遠景シルエット円筒用テクスチャ: 2048x512シームレス。
// 山並み2列＋木・家・灯台・ペンギン塔のランドマークを描き、フォグで溶かす
var _farRingTex = null;
function farRingTexture() {
  if (_farRingTex) return _farRingTex;
  const W = 2048, H = 512;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  let seed = 197;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 周期関数で作る山並み（継ぎ目なし）
  const ridge = (base, amps) => (x) => {
    let y = base;
    for (const [freq, amp, phase] of amps)
      y -= Math.abs(Math.sin(x / W * Math.PI * 2 * freq + phase)) * amp;
    return y;
  };
  const farRidge = ridge(430, [[3, 120, 0.4], [7, 70, 1.7], [13, 34, 4.1], [29, 14, 2.2]]);
  const nearRidge = ridge(486, [[2, 92, 2.6], [5, 58, 0.9], [11, 30, 3.3], [23, 13, 5.1]]);
  const drawRidge = (fn, top, bottom) => {
    const g = ctx.createLinearGradient(0, 140, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, fn(x));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // 稜線のハイライト
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = fn(x);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  drawRidge(farRidge, "#6f9fe6", "#8a76d4");
  // 遠い山の雪帽子と滝
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = farRidge(x);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 20); ctx.lineTo(x, y - 2); ctx.lineTo(x + 16, y + 20);
    ctx.quadraticCurveTo(x, y + 10, x - 16, y + 20);
    ctx.fill();
    if (i % 4 === 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y + 16);
      ctx.quadraticCurveTo(x + 6, y + 70, x - 2, y + 128); ctx.stroke();
    }
  }
  drawRidge(nearRidge, "#3f74c4", "#5f54b4");
  // 近い稜線の木・家・窓明かり（左右に折り返して継ぎ目を消す）
  const wrapDraw = (x, fn) => { fn(x - W); fn(x); fn(x + W); };
  for (let i = 0; i < 130; i++) {
    const x = rnd() * W;
    const y = nearRidge(x) + 8 + rnd() * 46;
    const h = 13 + rnd() * 17;
    wrapDraw(x, (xx) => {
      ctx.fillStyle = i % 5 === 0 ? "#e87fb0" : "#2e6aa8";
      ctx.beginPath();
      ctx.moveTo(xx - h * 0.34, y); ctx.lineTo(xx, y - h); ctx.lineTo(xx + h * 0.34, y);
      ctx.closePath(); ctx.fill();
    });
  }
  for (let i = 0; i < 34; i++) {
    const x = rnd() * W;
    const y = nearRidge(x) + 26 + rnd() * 60;
    wrapDraw(x, (xx) => {
      ctx.fillStyle = "#eef4ff";
      ctx.fillRect(xx - 9, y - 12, 18, 14);
      ctx.fillStyle = i % 3 ? "#e85d8f" : "#4f7fe8";
      ctx.beginPath();
      ctx.moveTo(xx - 12, y - 12); ctx.lineTo(xx, y - 24); ctx.lineTo(xx + 12, y - 12);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.fillRect(xx - 4, y - 8, 3.4, 4.4);
      ctx.fillRect(xx + 2, y - 8, 3.4, 4.4);
    });
  }
  // ランドマーク: 灯台とペンギン塔
  const lighthouse = (x) => {
    const y = nearRidge(x);
    wrapDraw(x, (xx) => {
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = k % 2 ? "#ff4f7d" : "#ffffff";
        ctx.fillRect(xx - 11 + k * 0.8, y - 18 - k * 17, 22 - k * 1.6, 17);
      }
      ctx.fillStyle = "#54607e";
      ctx.fillRect(xx - 13, y - 108, 26, 7);
      ctx.fillStyle = "#fff0b8";
      ctx.beginPath(); ctx.arc(xx, y - 116, 9, 0, 7); ctx.fill();
      ctx.fillStyle = "#d94f6b";
      ctx.beginPath();
      ctx.moveTo(xx - 13, y - 122); ctx.lineTo(xx, y - 142); ctx.lineTo(xx + 13, y - 122);
      ctx.closePath(); ctx.fill();
      const glow = ctx.createRadialGradient(xx, y - 116, 2, xx, y - 116, 52);
      glow.addColorStop(0, "rgba(255,233,168,0.75)");
      glow.addColorStop(1, "rgba(255,233,168,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(xx, y - 116, 52, 0, 7); ctx.fill();
    });
  };
  const pawTower = (x) => {
    const y = nearRidge(x);
    wrapDraw(x, (xx) => {
      ctx.fillStyle = "#ffe8d6";
      ctx.fillRect(xx - 17, y - 86, 34, 88);
      ctx.fillStyle = "#7a9fe8";
      ctx.beginPath();
      ctx.moveTo(xx - 24, y - 86); ctx.lineTo(xx, y - 128); ctx.lineTo(xx + 24, y - 86);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffc93c";
      ctx.beginPath(); ctx.arc(xx, y - 134, 6, 0, 7); ctx.fill();
      // 塔の壁にペンギンの絵（卵型＋白い腹＋くちばし）
      ctx.fillStyle = "#2b3448";
      ctx.beginPath(); ctx.ellipse(xx, y - 50, 10, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.ellipse(xx, y - 45, 6.4, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#f59a23";
      ctx.beginPath();
      ctx.moveTo(xx - 3.4, y - 56); ctx.lineTo(xx + 3.4, y - 56);
      ctx.lineTo(xx, y - 50.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.fillRect(xx - 4, y - 24, 8, 12);
    });
  };
  // 北側（試合画角の中央、u≒0.5）に灯台とペンギン塔を置き、
  // 残りはタイトル周回で見える位置に散らす
  lighthouse(952);
  pawTower(1096);
  lighthouse(330);
  pawTower(1420);
  lighthouse(1780);
  _farRingTex = finishTex(new THREE.CanvasTexture(cv));
  _farRingTex.wrapS = THREE.RepeatWrapping;
  return _farRingTex;
}
// 2.5D雲平面のシェーダー陰影（上面明るく・下面藤色・太陽側暖色）
function cloudPlaneMaterial(tex, opacity, shade) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uMap: { value: tex },
      uOpacity: { value: opacity },
      uShade: { value: new THREE.Color(shade) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform vec3 uShade;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        vec3 tint = mix(uShade, vec3(1.1), smoothstep(0.05, 0.82, vUv.y));
        tint *= 0.82 + 0.18 * smoothstep(0.0, 0.45, vUv.y);
        vec3 col = tex.rgb * tint;
        col += vec3(1.0, 0.82, 0.62) * smoothstep(0.55, 1.0, vUv.x) * tex.a * 0.1;
        gl_FragColor = vec4(col, tex.a * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
// 浮島の飾り付け。島モデル（上面y≒1.0・半径≒0.95）のローカル座標で作る。
// variant: 0家+滝 1灯台 2風車+滝 3鳥居とペンギン像 4ピクニック+滝 5天文台
function islandDressing(variant) {
  const group = new THREE.Group();
  const parts = [];   // 物理材質で統合
  const glowParts = []; // 発光（窓・灯り）
  let seed = 101 + variant * 37;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const boxGeo = cachedGeo("dressBox", () => new THREE.BoxGeometry(1, 1, 1));
  const cylGeo = cachedGeo("dressCyl", () => new THREE.CylinderGeometry(1, 1, 1, 10));
  const coneGeo = cachedGeo("dressCone", () => new THREE.ConeGeometry(1, 1, 10));
  const roofGeo = cachedGeo("dressRoof", () => new THREE.ConeGeometry(1, 1, 4));
  const P = (geo, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) =>
    parts.push({ geo, color, matrix: partMatrix(x, y, z, sx, sy, sz, rx, ry, rz) });
  const G = (geo, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) =>
    glowParts.push({ geo, color, matrix: partMatrix(x, y, z, sx, sy, sz, rx, ry, rz) });
  // 花と草むらと石畳
  const flowerCols = [0xff5d8f, 0xffc93c, 0xffffff, 0xff8fb5, 0xb9a8e8];
  for (let i = 0; i < 20; i++) {
    const a = rnd() * Math.PI * 2, r = 0.45 + rnd() * 0.42;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    P(cylGeo, 0x3f9e57, x, 1.05, z, 0.012, 0.09, 0.012);
    P(lowSphere(), flowerCols[i % 5], x, 1.12, z, 0.045, 0.04, 0.045);
    P(lowSphere(), 0xfff3b0, x, 1.145, z, 0.02, 0.016, 0.02);
  }
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, r = 0.3 + rnd() * 0.58;
    P(coneGeo, i % 2 ? 0x4cb364 : 0x63c978, Math.cos(a) * r, 1.06, Math.sin(a) * r,
      0.05, 0.13 + rnd() * 0.08, 0.05, (rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4);
  }
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    P(lowSphere(), 0xd8cfc4, 0.62 - t * 0.5, 1.015, 0.55 - t * 0.34,
      0.11, 0.03, 0.09, 0, i * 0.7, 0);
  }
  // 柵（縁の一部に弧状）
  const fenceA0 = variant * 1.15 + 2.4;
  let prevPost = null;
  for (let i = 0; i <= 6; i++) {
    const a = fenceA0 + i * 0.22;
    const x = Math.cos(a) * 0.84, z = Math.sin(a) * 0.84;
    P(cylGeo, 0xb07a4e, x, 1.1, z, 0.025, 0.2, 0.025);
    P(lowSphere(), 0xc98d5a, x, 1.21, z, 0.035, 0.03, 0.035);
    if (prevPost) {
      const mx = (x + prevPost[0]) / 2, mz = (z + prevPost[1]) / 2;
      const len = Math.hypot(x - prevPost[0], z - prevPost[1]);
      const ry = -Math.atan2(z - prevPost[1], x - prevPost[0]);
      P(boxGeo, 0xc98d5a, mx, 1.15, mz, len, 0.035, 0.03, 0, ry, 0);
      P(boxGeo, 0xb07a4e, mx, 1.05, mz, len, 0.03, 0.028, 0, ry, 0);
    }
    prevPost = [x, z];
  }
  const face = variant * 0.9 + 0.5; // 建物の向き
  const fx = Math.sin(face), fz = Math.cos(face);
  const bx = fx * 0.34, bz = fz * 0.34;
  const local = (lx, ly, lz) => [
    bx + lx * Math.cos(face) + lz * fx, ly, bz - lx * Math.sin(face) + lz * fz];
  if (variant === 0) { // 家
    let [x, y, z] = local(0, 1.19, 0);
    P(boxGeo, 0xfff3e0, x, y, z, 0.5, 0.38, 0.44, 0, face, 0);
    [x, y, z] = local(0, 1.56, 0);
    P(roofGeo, 0xe85d75, x, y, z, 0.47, 0.36, 0.44, 0, face + Math.PI / 4, 0);
    [x, y, z] = local(0, 1.74, 0);
    P(lowSphere(), 0xffc93c, x, y, z, 0.045, 0.045, 0.045);
    [x, y, z] = local(-0.1, 1.14, 0.235);
    P(boxGeo, 0x8a5a3a, x, y, z, 0.13, 0.26, 0.03, 0, face, 0);
    [x, y, z] = local(-0.1, 1.2, 0.255);
    G(lowSphere(), 0xffd94d, x, y, z, 0.022, 0.022, 0.012);
    for (const wx of [0.13, -0.19]) {
      [x, y, z] = local(wx, 1.26, 0.228);
      P(boxGeo, 0xffffff, x, y, z, 0.15, 0.15, 0.025, 0, face, 0);
      [x, y, z] = local(wx, 1.26, 0.242);
      G(boxGeo, 0xffe9a8, x, y, z, 0.115, 0.115, 0.015, 0, face, 0);
      [x, y, z] = local(wx, 1.15, 0.25);
      P(boxGeo, 0xff8fb5, x, y, z, 0.17, 0.035, 0.06, 0, face, 0);
    }
    [x, y, z] = local(0.16, 1.62, -0.1);
    P(boxGeo, 0xc98d7a, x, y, z, 0.1, 0.24, 0.1, 0, face, 0);
    for (let i = 0; i < 3; i++) {
      [x, y, z] = local(0.16 + i * 0.05, 1.82 + i * 0.13, -0.1 - i * 0.03);
      const r = 0.055 + i * 0.03;
      P(lowSphere(), 0xffffff, x, y, z, r, r * 0.8, r);
    }
    [x, y, z] = local(0.34, 1.1, 0.3);
    P(cylGeo, 0x63b8d6, x, y, z, 0.07, 0.18, 0.07); // バケツ
  } else if (variant === 1) { // 灯台
    P(cylGeo, 0xb8a89a, bx, 1.06, bz, 0.24, 0.12, 0.24);
    for (let k = 0; k < 5; k++)
      P(cylGeo, k % 2 ? 0xff8fb5 : 0xffffff, bx, 1.22 + k * 0.17, bz,
        0.175 - k * 0.012, 0.17, 0.175 - k * 0.012);
    P(cylGeo, 0x54607e, bx, 2.1, bz, 0.21, 0.06, 0.21);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      P(cylGeo, 0x54607e, bx + Math.cos(a) * 0.19, 2.2, bz + Math.sin(a) * 0.19,
        0.014, 0.14, 0.014);
    }
    G(lowSphere(), 0xfff0b8, bx, 2.28, bz, 0.125, 0.14, 0.125);
    P(coneGeo, 0xd94f6b, bx, 2.52, bz, 0.21, 0.24, 0.21);
    P(lowSphere(), 0xffc93c, bx, 2.67, bz, 0.04, 0.04, 0.04);
    let [x, y, z] = local(0, 1.16, 0.185);
    P(boxGeo, 0x8a5a3a, x, y, z, 0.12, 0.24, 0.03, 0, face, 0);
    [x, y, z] = local(0, 1.62, 0.155);
    G(boxGeo, 0xffe9a8, x, y, z, 0.09, 0.12, 0.02, 0, face, 0);
    const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffe9a8, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    lampGlow.position.set(bx, 2.28, bz);
    lampGlow.scale.setScalar(1.15);
    group.add(lampGlow);
  } else if (variant === 2) { // 風車
    P(cylGeo, 0xfff0dc, bx, 1.34, bz, 0.2, 0.68, 0.2);
    P(cylGeo, 0xffc2d8, bx, 1.06, bz, 0.23, 0.12, 0.23);
    P(coneGeo, 0x7a9fe8, bx, 1.86, bz, 0.27, 0.36, 0.27);
    let [x, y, z] = local(0, 1.18, 0.2);
    P(boxGeo, 0x8a5a3a, x, y, z, 0.12, 0.26, 0.03, 0, face, 0);
    [x, y, z] = local(0.12, 1.5, 0.17);
    G(boxGeo, 0xffe9a8, x, y, z, 0.09, 0.11, 0.02, 0, face, 0);
    const bladeParts = [];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4;
      bladeParts.push({ geo: boxGeo, color: k % 2 ? 0xffffff : 0xffd6e7,
        matrix: partMatrix(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0,
          0.13, 0.52, 0.025, 0, 0, a - Math.PI / 2) });
      bladeParts.push({ geo: lowSphere(), color: 0xff5d8f,
        matrix: partMatrix(Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0,
          0.05, 0.05, 0.035) });
    }
    bladeParts.push({ geo: lowSphere(), color: 0xffc93c,
      matrix: partMatrix(0, 0, 0.02, 0.085, 0.085, 0.06) });
    const spinner = mergePartsIndexed(bladeParts, naturalVertexMat());
    const [hx, hy, hz] = local(0, 1.72, 0.3);
    spinner.position.set(hx, hy, hz);
    spinner.rotation.y = face;
    spinner.userData.spinSpeed = 0.9;
    group.add(spinner);
    group.userData.spinner = spinner;
  } else if (variant === 3) { // 鳥居とペンギン像
    for (const px of [-0.26, 0.26]) {
      const [x, y, z] = local(px, 1.32, 0.18);
      P(cylGeo, 0xe85d4f, x, y, z, 0.045, 0.64, 0.045);
    }
    let [x, y, z] = local(0, 1.68, 0.18);
    P(boxGeo, 0xe85d4f, x, y, z, 0.78, 0.07, 0.09, 0, face, 0);
    [x, y, z] = local(0, 1.5, 0.18);
    P(boxGeo, 0xd94f42, x, y, z, 0.6, 0.055, 0.07, 0, face, 0);
    [x, y, z] = local(0, 1.59, 0.18);
    P(boxGeo, 0xe85d4f, x, y, z, 0.06, 0.14, 0.06, 0, face, 0);
    // ペンギン像（右羽を上げた招きペンギン）
    const [cx, cz] = local(0, 0, -0.22);
    P(cylGeo, 0xb8a89a, cx, 1.05, cz, 0.2, 0.1, 0.2);
    P(lowSphere(), 0x2b3448, cx, 1.32, cz, 0.165, 0.23, 0.145);
    {
      const [bx2, by2, bz2] = local(0, 1.30, -0.115);
      P(lowSphere(), 0xffffff, bx2, by2, bz2, 0.115, 0.165, 0.07);
      const [ex2, ey2, ez2] = local(0.055, 1.50, -0.105);
      P(lowSphere(), 0x1c2129, ex2, ey2, ez2, 0.02, 0.024, 0.016);
      const [ex3, ey3, ez3] = local(-0.055, 1.50, -0.105);
      P(lowSphere(), 0x1c2129, ex3, ey3, ez3, 0.02, 0.024, 0.016);
      const [kx, ky, kz] = local(0, 1.455, -0.085);
      P(coneGeo, 0xf59a23, kx, ky, kz, 0.038, 0.09, 0.03,
        Math.PI / 2 + 0.15, face, 0);
      const [wx, wy, wz] = local(0.185, 1.52, -0.20);
      P(lowSphere(), 0x2b3448, wx, wy, wz, 0.045, 0.13, 0.07, 0, 0, -0.5);
      const [wx2, wy2, wz2] = local(-0.175, 1.30, -0.20);
      P(lowSphere(), 0x2b3448, wx2, wy2, wz2, 0.045, 0.12, 0.07, 0, 0, 0.25);
      for (const fside of [-0.07, 0.07]) {
        const [ftx, fty, ftz] = local(fside, 1.115, -0.13);
        P(lowSphere(), 0xf59a23, ftx, fty, ftz, 0.055, 0.025, 0.09);
      }
      const [clx, cly, clz] = local(0, 1.42, -0.10);
      P(lowSphere(), 0xff5d8f, clx, cly, clz, 0.1, 0.04, 0.075);
    }
    for (const lx of [-0.42, 0.42]) {
      const [lx2, lz2] = local(lx, 0, 0.3);
      P(cylGeo, 0x8a7a6a, lx2, 1.12, lz2, 0.035, 0.24, 0.035);
      G(boxGeo, 0xffe9a8, lx2, 1.3, lz2, 0.11, 0.12, 0.11, 0, face, 0);
      P(roofGeo, 0x6a5a4e, lx2, 1.42, lz2, 0.12, 0.09, 0.12, 0, face + Math.PI / 4, 0);
    }
  } else if (variant === 4) { // ピクニック
    let [x, y, z] = local(0, 1.03, 0);
    P(boxGeo, 0xff8fb5, x, y, z, 0.62, 0.03, 0.5, 0, face, 0);
    [x, y, z] = local(0, 1.045, 0);
    P(boxGeo, 0xffffff, x, y, z, 0.5, 0.012, 0.38, 0, face, 0);
    [x, y, z] = local(-0.14, 1.12, 0.05);
    P(boxGeo, 0xc98d5a, x, y, z, 0.24, 0.16, 0.18, 0, face + 0.3, 0);
    [x, y, z] = local(-0.14, 1.22, 0.05);
    P(boxGeo, 0xa87a4e, x, y, z, 0.26, 0.04, 0.2, 0, face + 0.3, 0);
    for (let i = 0; i < 5; i++) {
      [x, y, z] = local(0.08 + rnd() * 0.2, 1.08, -0.12 + rnd() * 0.24);
      P(lowSphere(), flowerCols[i % 5], x, y, z, 0.04, 0.035, 0.04);
    }
    // パラソル
    const [ux, uz] = local(0.3, 0, -0.28);
    P(cylGeo, 0xffffff, ux, 1.42, uz, 0.022, 0.85, 0.022, 0.16, 0, 0.1);
    P(coneGeo, 0xff8fb5, ux + 0.07, 1.88, uz, 0.52, 0.24, 0.52, 0.16, 0, 0.1);
    P(coneGeo, 0xffffff, ux + 0.07, 1.9, uz, 0.34, 0.18, 0.34, 0.16, 0.4, 0.1);
    P(lowSphere(), 0xffc93c, ux + 0.09, 2.02, uz, 0.04, 0.04, 0.04);
    // 小さな旗のポール2本
    for (const px of [-0.44, 0.44]) {
      const [pxx, pzz] = local(px, 0, 0.42);
      P(cylGeo, 0xb07a4e, pxx, 1.3, pzz, 0.02, 0.6, 0.02);
    }
  } else { // 天文台
    P(cylGeo, 0xe8e2f4, bx, 1.3, bz, 0.3, 0.6, 0.3);
    P(cylGeo, 0xb9a8e8, bx, 1.04, bz, 0.34, 0.1, 0.34);
    const domeGeo = cachedGeo("dressDome",
      () => new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2));
    P(domeGeo, 0x63b8d6, bx, 1.6, bz, 0.32, 0.3, 0.32);
    P(lowSphere(), 0xffc93c, bx, 1.94, bz, 0.045, 0.045, 0.045);
    let [x, y, z] = local(0, 1.18, 0.3);
    P(boxGeo, 0x54607e, x, y, z, 0.13, 0.28, 0.03, 0, face, 0);
    [x, y, z] = local(0.18, 1.42, 0.24);
    G(boxGeo, 0xffe9a8, x, y, z, 0.1, 0.12, 0.02, 0, face, 0);
    // 望遠鏡
    const [tx2, tz2] = local(0.42, 0, 0.34);
    P(cylGeo, 0x54607e, tx2, 1.16, tz2, 0.03, 0.32, 0.03);
    P(cylGeo, 0xffc93c, tx2 + fx * 0.08, 1.42, tz2 + fz * 0.08,
      0.055, 0.42, 0.055, Math.PI / 3.2 * fz, 0, -Math.PI / 3.2 * fx);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.4;
      G(lowSphere(), 0xfff3b0, bx + Math.cos(a) * 0.42, 1.75 + (i % 2) * 0.22,
        bz + Math.sin(a) * 0.42, 0.03, 0.03, 0.03);
    }
  }
  group.add(mergePartsIndexed(parts, naturalVertexMat(), true));
  if (glowParts.length)
    group.add(mergePartsIndexed(glowParts,
      new THREE.MeshBasicMaterial({ vertexColors: true })));
  // 滝（家・風車・ピクニックの島）
  if (variant === 0 || variant === 2 || variant === 4) {
    const a = face + 2.2;
    const wx = Math.cos(a) * 0.9, wz = Math.sin(a) * 0.9;
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 2.6, 1, 6),
      new THREE.MeshBasicMaterial({ map: waterfallTexture(), transparent: true,
        opacity: 0.62, depthWrite: false, side: THREE.DoubleSide }));
    fall.position.set(wx, -0.32, wz);
    fall.rotation.y = Math.PI / 2 - a;
    group.add(fall);
    const foam = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexture(), transparent: true, opacity: 0.75, depthWrite: false }));
    foam.position.set(Math.cos(a) * 1.02, -1.68, Math.sin(a) * 1.02);
    foam.scale.set(0.95, 0.45, 1);
    group.add(foam);
  }
  return group;
}
// ペンギンバルーン（籠つき・白い腹とくちばし・羽）
function makePawBalloon(color) {
  const group = new THREE.Group();
  const base = new THREE.Color(color);
  const dark = base.clone().multiplyScalar(0.76).getHex();
  const parts = [
    { geo: unitSphere(), color,
      matrix: partMatrix(0, 0.08, 0, 0.82, 0.98, 0.72) },
    { geo: lowSphere(), color: 0xffffff,
      matrix: partMatrix(0, -0.08, 0.42, 0.52, 0.68, 0.34) },
    { geo: lowSphere(), color: 0xffffff,
      matrix: partMatrix(-0.34, 0.52, 0.55, 0.24, 0.13, 0.08, 0, 0, 0.5) },
    { geo: lowSphere(), color: 0x1c2129,
      matrix: partMatrix(-0.24, 0.42, 0.66, 0.07, 0.085, 0.05) },
    { geo: lowSphere(), color: 0x1c2129,
      matrix: partMatrix(0.24, 0.42, 0.66, 0.07, 0.085, 0.05) },
    { geo: lowSphere(), color,
      matrix: partMatrix(-0.88, -0.05, 0, 0.16, 0.52, 0.30, 0, 0, 0.35) },
    { geo: lowSphere(), color,
      matrix: partMatrix(0.88, -0.05, 0, 0.16, 0.52, 0.30, 0, 0, -0.35) },
    { geo: lowSphere(), color: 0xf59a23,
      matrix: partMatrix(-0.26, -0.92, 0.18, 0.20, 0.08, 0.30) },
    { geo: lowSphere(), color: 0xf59a23,
      matrix: partMatrix(0.26, -0.92, 0.18, 0.20, 0.08, 0.30) }
  ];
  const beakGeo = cachedGeo("balloonBeak", () => {
    const geo = new THREE.ConeGeometry(0.17, 0.42, 18);
    geo.scale(1, 1, 0.55);
    return geo;
  });
  parts.push({ geo: beakGeo, color: 0xf59a23,
    matrix: partMatrix(0, 0.24, 0.78, 1, 1, 1, Math.PI / 2 + 0.16, 0, 0) });
  const seamGeo = cachedGeo("balloonSeam", () => new THREE.TorusGeometry(0.84, 0.032, 10, 40));
  parts.push({ geo: seamGeo, color: dark,
    matrix: partMatrix(0, 0.08, 0, 0.98, 1.16, 0.86) });
  const basketGeo = cachedGeo("balloonBasket",
    () => new THREE.CylinderGeometry(0.24, 0.17, 0.26, 12));
  parts.push({ geo: basketGeo, color: 0xb07a4e,
    matrix: partMatrix(0, -1.78, 0, 1, 1, 1) });
  const rimGeo = cachedGeo("balloonRim", () => new THREE.TorusGeometry(0.24, 0.035, 8, 20));
  parts.push({ geo: rimGeo, color: 0x8a5a3a,
    matrix: partMatrix(0, -1.66, 0, 1, 1, 1, Math.PI / 2, 0, 0) });
  const stringGeo = cachedGeo("balloonStr", () => new THREE.CylinderGeometry(0.016, 0.016, 1, 6));
  for (const [sx, rz] of [[-0.3, 0.32], [0, 0], [0.3, -0.32]])
    parts.push({ geo: stringGeo, color: 0xffffff,
      matrix: partMatrix(sx * 0.72, -1.26, 0, 1, 0.85, 1, 0, 0, rz) });
  group.add(mergePartsIndexed(parts, naturalVertexMat(), true));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity: 0.32,
    blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(3.4);
  glow.position.y = 0.15;
  group.add(glow);
  return group;
}


// 効果音定義（サイクル3仕様: 合成パラメータ初期値、定数として1か所に）
var SFX_DEFS = {
  crack:      { vol: 0.11, dur: 0.08, minGap: 165, play: (g, v, p) => g.noise("se", { dur: 0.08, vol: v, f0: 1200 * p, q: 1.1 }) },
  tick:       { vol: 0.07, dur: 0.04, play: (g, v, p) => g.tone("se", { type: "square", f0: 880 * p, dur: 0.04, vol: v }) },
  tileFall:   { vol: 0.14, dur: 0.35, minGap: 120, play: (g, v, p) => g.noise("se", { dur: 0.35, vol: v, type: "lowpass", f0: 800 * p, f1: 200 }) },
  jump:       { vol: 0.12, dur: 0.18, play: (g, v, p) => g.tone("se", { f0: 150 * p, f1: 600 * p, dur: 0.18, vol: v }) },
  land:       { vol: 0.14, dur: 0.12, play: (g, v, p) => { g.noise("se", { dur: 0.12, vol: v * 0.8, type: "lowpass", f0: 300 }); g.tone("se", { f0: 90 * p, dur: 0.12, vol: v }); } },
  punchSwing: { vol: 0.09, dur: 0.12, play: (g, v, p) => g.noise("se", { dur: 0.12, vol: v, f0: 600 * p, f1: 1800 * p, q: 2 }) },
  punchHit:   { vol: 0.24, dur: 0.15, play: (g, v, p) => { g.tone("se", { f0: 160 * p, f1: 60, dur: 0.15, vol: v }); g.tone("se", { f0: 320 * p, dur: 0.08, vol: v * 0.5 }); g.noise("se", { dur: 0.07, vol: v * 0.6, f0: 900 * p }); } },
  stun:       { vol: 0.18, dur: 0.5, global: true, play: (g, v, p) => { [660, 440, 330].forEach((f, i) => g.tone("se", { type: "triangle", f0: f * p, dur: 0.16, vol: v, delay: i * 0.13 })); [0, 0.12].forEach((d) => g.tone("se", { f0: 1560 * p, dur: 0.08, vol: v * 0.5, delay: 0.3 + d })); } },
  stunRecover:{ vol: 0.12, dur: 0.2, play: (g, v, p) => { g.tone("se", { f0: 523 * p, dur: 0.1, vol: v }); g.tone("se", { f0: 784 * p, dur: 0.12, vol: v, delay: 0.09 }); } },
  outSelf:    { vol: 0.22, dur: 0.8, global: true, play: (g, v, p) => { g.noise("se", { dur: 0.5, vol: v * 0.6, type: "lowpass", f0: 700, f1: 180 }); } },
  outOther:   { vol: 0.1, dur: 0.25, global: true, play: (g, v, p) => g.tone("se", { type: "triangle", f0: 440 * p, f1: 220 * p, dur: 0.25, vol: v }) },
  count:      { vol: 0.16, dur: 0.12, global: true, play: (g, v, p) => g.tone("ui", { type: "square", f0: 660 * p, dur: 0.12, vol: v }) },
  go:         { vol: 0.2, dur: 0.4, global: true, play: (g, v, p) => { g.tone("ui", { f0: 880 * p, f1: 1320 * p, dur: 0.35, vol: v }); } },
  win:        { vol: 0.22, dur: 1.2, global: true, play: (g, v, p) => { [523, 659, 784, 1046].forEach((f, i) => g.tone("se", { type: "triangle", f0: f * p, dur: 0.32, vol: v, delay: i * 0.14 })); g.noise("se", { dur: 0.7, vol: v * 0.35, type: "highpass", f0: 3000, delay: 0.1 }); } },
  button:     { vol: 0.1, dur: 0.06, global: true, play: (g, v, p) => { g.tone("ui", { f0: 740 * p, dur: 0.06, vol: v }); g.tone("ui", { f0: 1480 * p, dur: 0.05, vol: v * 0.4 }); } },
  join:       { vol: 0.12, dur: 0.15, global: true, play: (g, v, p) => { g.tone("ui", { f0: 587 * p, dur: 0.09, vol: v }); g.tone("ui", { f0: 880 * p, dur: 0.12, vol: v, delay: 0.07 }); } }
};

class CatSurvivalGame {
  cb;
  renderer;
  scene = new THREE.Scene;
  camera;
  sun;
  tileMeshes = [];
  tileTopMeshes = [];
  clouds = null;
  birds = [];
  islands = [];
  propClouds = null;
  propsAdded = false;
  spinners = [];
  orbitDecor = null;
  petals = null;
  seaMat = null;
  farFlock = null;
  boats = null;
  fishBubbles = [];
  cloudPlanes = [];
  grassMeshes = [];
  grassMat = null;
  composer = null;
  dofPass = null;
  gradePass = null;
  depthTarget = null;
  depthMaterial = null;
  focusDistance = 18;
  particles = null;
  shake = 0; // trauma値（0〜1）。揺れ量はtrauma²
  hitstopT = 0;
  frozenNow = 0;
  lastMeowAt = 0;
  lastCrackAt = 0;
  fovKick = 0;
  confettiT = 0;
  dustT = 0;
  qualityT = 0;
  qualityLevel = 1;
  frameAcc = 0;
  frameCount = 0;
  frameTimes = new Float32Array(240); // フレーム時間リング（GCなしでp95を測る）
  frameTimeIdx = 0;
  frameTimeCount = 0;
  qualityCooldownUntil = 0;
  qualityGoodWindows = 0;
  qualityWarmUntil = 0;
  _tmpVec = null;
  _tmpVec2 = null;
  _tmpColor2 = null;
  _tmpColor3 = null;
  _dirtyLayers = new Set();
  _mergedInput = { mx: 0, mz: 0, jump: false, punch: false };
  _aliveFlags = new Array(12).fill(true);
  _hudState = {};
  _depthHidden = null;
  _depthHiddenDirty = true;
  tilesPerLayerList = [];
  layerOpacity = [1, 1, 1, 1];
  fish;
  game;
  catMeshes = [];
  started = false;
  raf = 0;
  last = performance.now();
  accumulator = 0;
  camPos = new THREE.Vector3(0, 14, 16);
  resultShown = false;
  warnedTile = -1;
  audio = null;
  aspect = 1;
  disposed = false;
  reducedMotion = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  dummy = new THREE.Object3D;
  tmpColor = new THREE.Color;
  baseColors = [];
  input = { mx: 0, mz: 0, jump: false, punch: false };
  localIndex = 0;
  mode = "solo"; // solo | net（入力同期）
  humanSeats = new Set([0]); // 人間席（netではロスターの席）
  netDriver = null; // net時: 毎フレーム呼ばれ、適用可能なtickを進める関数
  netPrev = null; // tick適用直前のペンギン位置（20Hz更新の描画補間用）
  netTickAt = 0;
  constructor(container, cb) {
    this.cb = cb;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !SOFTWARE_GL, powerPreference: "high-performance",
      stencil: false });
    this.qualityLevel = initialQualityLevel();
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpColor2 = new THREE.Color();
    this._tmpColor3 = new THREE.Color();
    this.renderer.setPixelRatio(this.qualityPixelRatio(
      container.clientWidth || window.innerWidth || 390,
      container.clientHeight || window.innerHeight || 700));
    this.qualityWarmUntil = performance.now() + 2500;
    this.renderer.info.autoReset = false; // 1フレーム分（影・深度・合成）を数える
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.shadowFrame = 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (THREE.SRGBColorSpace) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    _maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    container.appendChild(this.renderer.domElement);
    // フォグ色＝背景色＝空シェーダーの地平線色を一致させ、遠景の
    // エッジを溶かして奥行きを作る
    this.scene.background = new THREE.Color(0x8fd4f5);
    applyEnvironment(this.scene, this.renderer, 0.54);
    // 霧は遠景の縁を溶かす程度に弱める（試合画角の帯で
    // 山並み・浮島の輪郭が白霞みに消えないように）
    this.scene.fog = new THREE.Fog(0xb9d3e2, 96, 310);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.setupPost();
    // 空ドーム: フラグメントシェーダーで描くので解像度に依存せず、
    // グラデーションの段差（バンディング）も出ない。太陽・巻雲・地平の
    // 霞まで1枚で描く
    {
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        defines: SOFTWARE_GL ? { CHEAP: 1 } : {},
        uniforms: {
          uSunDir: { value: new THREE.Vector3(0.55, 0.15, -0.82).normalize() },
          uTop: { value: new THREE.Color(0x2a7cd6) },
          uMid: { value: new THREE.Color(0x2b9be8) },
          uHorizon: { value: new THREE.Color(0x8fd4f5) },
          uLow: { value: new THREE.Color(0xff8fbe) },
          uDeep: { value: new THREE.Color(0x7260d4) },
          uSun: { value: new THREE.Color(0xffe9b0) }
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uSunDir, uTop, uMid, uHorizon, uLow, uDeep, uSun;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                       mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
          }
          void main() {
            vec3 d = normalize(vDir);
            float t = d.y;
            vec3 col;
            if (t > 0.08) col = mix(uMid, uTop, smoothstep(0.08, 0.55, t));
            else if (t > -0.06) col = mix(uHorizon, uMid, smoothstep(-0.06, 0.08, t));
            else if (t > -0.36) col = mix(uLow, uHorizon, smoothstep(-0.36, -0.06, t));
            else col = mix(uDeep, uLow, smoothstep(-0.95, -0.36, t));
            // 太陽の光芒と円盤
            float sd = max(dot(d, uSunDir), 0.0);
            col += uSun * (pow(sd, 10.0) * 0.34 + pow(sd, 60.0) * 0.55);
            col += vec3(1.0, 0.97, 0.88) * smoothstep(0.99925, 0.99965, sd) * 1.15;
            col += uSun * smoothstep(0.9975, 0.99925, sd) * 0.35;
            #ifndef CHEAP
            // 高い巻雲（方向ベースのノイズで筋状に）
            float az = atan(d.z, d.x);
            float cirrus = noise(vec2(az * 4.5, t * 26.0))
                         * noise(vec2(az * 9.0 + 7.0, t * 40.0));
            float cirrusMask = smoothstep(0.04, 0.22, t) * (1.0 - smoothstep(0.45, 0.8, t));
            col = mix(col, vec3(1.0, 0.99, 1.0),
                      smoothstep(0.32, 0.62, cirrus) * cirrusMask * 0.34);
            #endif
            // 遠くの積雲シルエット（試合画角の帯 t≒-0.4〜0 に
            // 白い頂と藤色の影を置いて、空が白い壁にならないように）
            {
              vec2 cp = d.xz / (0.42 + abs(t)) * 2.1;
              float cn = noise(cp * 1.6 + vec2(0.0, t * 5.0)) * 0.62
                       + noise(cp * 3.4 - vec2(1.7, t * 9.0)) * 0.38;
              float band = smoothstep(-0.46, -0.3, t)
                         * (1.0 - smoothstep(-0.1, 0.03, t));
              float cmask = smoothstep(0.52, 0.72, cn) * band;
              vec3 ccol = mix(vec3(0.52, 0.48, 0.86), vec3(1.02, 0.99, 1.0),
                              smoothstep(-0.34, -0.08, t + (cn - 0.6) * 0.22));
              ccol += vec3(1.0, 0.72, 0.5) * pow(sd, 3.0) * 0.22;
              col = mix(col, ccol, cmask * 0.62);
            }
            // 地平近くの霞（弱め）
            col = mix(col, uHorizon, (1.0 - smoothstep(0.0, 0.1, abs(t + 0.015))) * 0.16);
            // ディザで段差を消す
            col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), skyMat);
      sky.position.y = -30;
      sky.renderOrder = -10;
      sky.frustumCulled = false;
      this.scene.add(sky);
    }
    // 虹: 帯7色を頂点カラーで1メッシュに統合（副虹も同様）。
    // 端は頂点アルファで溶かして雲に沈むように見せる
    {
      const rainbowCols = [0xff4f7d, 0xff8a2e, 0xffd93d, 0x35cf7a, 0x1fb2f2, 0x6f5ff0, 0xb04fe8];
      const mergedBands = (bands, opacity, additive = false) => {
        let vTotal = 0, iTotal = 0;
        const geos = bands.map(([radius, tube, col]) => {
          const geo = new THREE.TorusGeometry(radius, tube, 8, 72, Math.PI);
          const posA = geo.attributes.position;
          const cols = new Float32Array(posA.count * 4);
          const c = new THREE.Color(col);
          for (let i = 0; i < posA.count; i++) {
            const ang = Math.atan2(posA.getY(i), posA.getX(i));
            const fade = Math.pow(Math.max(0, Math.sin(ang)), 0.32);
            // 管の丸み（正面明るく縁は沈む）と帯の内側の影で
            // 単色フラット塗りにならないようにする
            const nz = geo.attributes.normal.getZ(i);
            const radial = Math.hypot(posA.getX(i), posA.getY(i));
            const across = Math.min(1, Math.max(0,
              (radial - (radius - tube)) / (tube * 2)));
            const shade = (0.72 + 0.34 * Math.max(0, nz)) * (0.8 + 0.28 * across);
            cols.set([c.r * shade, c.g * shade, c.b * shade, fade], i * 4);
          }
          geo.setAttribute("color", new THREE.BufferAttribute(cols, 4));
          vTotal += posA.count;
          iTotal += geo.index.count;
          return geo;
        });
        const pos = new Float32Array(vTotal * 3);
        const nor = new Float32Array(vTotal * 3);
        const col = new Float32Array(vTotal * 4);
        const index = new Uint32Array(iTotal);
        let off = 0, iOff = 0;
        for (const geo of geos) {
          pos.set(geo.attributes.position.array, off * 3);
          nor.set(geo.attributes.normal.array, off * 3);
          col.set(geo.attributes.color.array, off * 4);
          for (let i = 0; i < geo.index.count; i++)
            index[iOff + i] = off + geo.index.getX(i);
          iOff += geo.index.count;
          off += geo.attributes.position.count;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
        geo.setIndex(new THREE.BufferAttribute(index, 1));
        const arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
          transparent: true, opacity, vertexColors: true,
          fog: false, depthWrite: false,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
        // 試合画角の帯に弧全体が入る大きさ・高さに置く
        arc.position.set(0, -39, -74);
        arc.rotation.z = 0.03;
        arc.renderOrder = -9;
        arc.frustumCulled = false;
        this.scene.add(arc);
        return arc;
      };
      mergedBands(rainbowCols.map((col, i) => [35 - i * 1.55, 0.85, col]), 0.62);
      mergedBands([...rainbowCols].reverse().map((col, i) =>
        [43 - i * 1.2, 0.62, col]), 0.24);
      mergedBands([[27, 4.2, 0xfff2f8]], 0.07, true);
      // 虹の足元の雲
      for (const fx of [-33, 33]) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: cloudTexture(), transparent: true, opacity: 0.85,
          depthWrite: false, fog: false }));
        sp.position.set(fx, -38, -72);
        sp.scale.set(25, 11.5, 1);
        sp.renderOrder = -8;
        this.scene.add(sp);
      }
    }
    this.sun = new THREE.DirectionalLight(0xffe3bd, 3.15);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SOFTWARE_GL ? 512 : 2048,
      SOFTWARE_GL ? 512 : 2048);
    this.sun.shadow.camera.left = -13.5;
    this.sun.shadow.camera.right = 13.5;
    this.sun.shadow.camera.top = 13.5;
    this.sun.shadow.camera.bottom = -13.5;
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 90;
    this.sun.shadow.bias = -0.00022;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = SOFTWARE_GL ? 5 : 8;
    if ("intensity" in this.sun.shadow) this.sun.shadow.intensity = 1;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xcfe6f5, 0x9a8a76, 0.27));
    const rim = new THREE.DirectionalLight(0xffd9c2, 0.42);
    rim.position.set(-20, 14, -24);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0xd6ecff, 0.24);
    fill.position.set(10, 8, 26);
    this.scene.add(fill);
    this.game = createGame(42);
    this.game.phase = "title";
    // タイルは全1144枚が三角形の大半を占めるため、フォーカス層だけ
    // 高分割（near）、他層は低分割（far）にして毎フレーム差し替える。
    // 下層は画面上で小さく、上層は半透明なので見た目の差は出ない。
    const tileProfile = [
      [0.66, -0.36], [0.86, -0.22], [0.975, 0.12], [0.96, 0.26], [0.9, 0.32]
    ];
    const tileTopProfile = [
      [0.88, -0.11], [1.0, 0.02], [0.94, 0.105], [0.8, 0.145]
    ];
    const nearSeg = SOFTWARE_GL ? 12 : 18;
    const farSeg = SOFTWARE_GL ? 6 : 12;
    // 遠層は断面のリング数も減らす（画面上で小さく、輪郭の差は出ない）。
    // タイル1144枚が三角形の大半を占めるため、ここが効く
    const tileProfileFar = [[0.66, -0.36], [0.975, 0.12], [0.9, 0.32]];
    const tileTopProfileFar = [[0.88, -0.11], [1.0, 0.02], [0.8, 0.145]];
    this.tileGeoNear = hexProfileGeometry(TILE_SIZE, tileProfile, true, 0, nearSeg);
    this.tileGeoFar = hexProfileGeometry(TILE_SIZE, tileProfileFar, true, 0, farSeg, false);
    this.tileTopGeoNear = hexProfileGeometry(TILE_SIZE * 0.9, tileTopProfile, true, 0.05, nearSeg);
    this.tileTopGeoFar = hexProfileGeometry(TILE_SIZE * 0.9, tileTopProfileFar, true, 0.05, farSeg, false);
    const tileGeo = this.tileGeoFar;
    const tileTopGeo = this.tileTopGeoFar;
    // 層ごとにタイル数が違う（下ほど広い）
    this.tilesPerLayerList = LAYER_RADII.map((_, layer) =>
      this.game.tiles.filter((t) => t.layer === layer).length);
    for (let layer = 0; layer < LAYERS; layer++) {
      const count = this.tilesPerLayerList[layer];
      const mesh = new THREE.InstancedMesh(tileGeo,
        new THREE.MeshStandardMaterial({
          color: 0xffffff, roughness: 0.92, metalness: 0,
          envMapIntensity: 0.42,
          map: fabricTexture(), bumpMap: fabricTexture(), bumpScale: 0.08 }), count);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const top = new THREE.InstancedMesh(tileTopGeo,
        new THREE.MeshStandardMaterial({
          color: 0xffffff, roughness: 0.86, metalness: 0,
          envMapIntensity: 0.48,
          map: this.tileTexture(), bumpMap: this.tileTexture(), bumpScale: 0.05 }), count);
      top.castShadow = false;
      top.receiveShadow = true;
      top.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh, top);
      this.tileMeshes.push(mesh);
      this.tileTopMeshes.push(top);
    }
    this.buildParticles();
    // ひび割れデカールと危険リング（全タイル分を各1ドローで）
    {
      const totalTiles = this.game.tiles.length;
      const crackGeo = new THREE.CircleGeometry(TILE_SIZE * 0.88, 18);
      crackGeo.rotateX(-Math.PI / 2);
      this.crackMesh = new THREE.InstancedMesh(crackGeo,
        new THREE.MeshBasicMaterial({
          map: this.crackTexture(), transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2 }), totalTiles);
      this.crackMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.crackMesh.renderOrder = 3;
      this.crackMesh.frustumCulled = false;
      const ringGeo = new THREE.RingGeometry(TILE_SIZE * 0.8, TILE_SIZE * 0.97, 24);
      ringGeo.rotateX(-Math.PI / 2);
      this.dangerMesh = new THREE.InstancedMesh(ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -3 }), totalTiles);
      this.dangerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.dangerMesh.renderOrder = 4;
      this.dangerMesh.frustumCulled = false;
      const zero = new THREE.Object3D();
      zero.scale.setScalar(0.0001);
      zero.position.y = -999;
      zero.updateMatrix();
      for (let i = 0; i < totalTiles; i++) {
        this.crackMesh.setMatrixAt(i, zero.matrix);
        this.dangerMesh.setMatrixAt(i, zero.matrix);
        this.dangerMesh.setColorAt(i, new THREE.Color(0xff3b30));
      }
      this.crackMesh.count = 0;
      this.dangerMesh.count = 0;
      this.scene.add(this.crackMesh, this.dangerMesh);
      this.fxTiles = new Set();
    }
    // 遥か下の海（脱落先）: シェーダーで波紋・きらめき・太陽の反射路を
    // 描くので、どれだけ大きく映っても解像度が落ちない
    {
      this.seaMat = new THREE.ShaderMaterial({
        fog: false,
        defines: SOFTWARE_GL ? { CHEAP: 1 } : {},
        uniforms: {
          uTime: { value: 0 },
          uNear: { value: new THREE.Color(0x2fb3e2) },
          uMid: { value: new THREE.Color(0x2b93d2) },
          uFar: { value: new THREE.Color(0x2b74c8) },
          uHorizon: { value: new THREE.Color(0x6fa8e0) },
          uSun: { value: new THREE.Color(0xffe2a0) }
        },
        vertexShader: `
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          varying vec3 vWorld;
          uniform float uTime;
          uniform vec3 uNear, uMid, uFar, uHorizon, uSun;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                       mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
          }
          void main() {
            vec2 xz = vWorld.xz;
            float r = length(xz);
            float ang = atan(xz.y, xz.x);
            vec3 col = mix(uNear, uMid, smoothstep(8.0, 62.0, r));
            col = mix(col, uFar, smoothstep(62.0, 128.0, r));
            col = mix(col, uHorizon, smoothstep(128.0, 196.0, r) * 0.8);
            // うねりの明暗
            float swell = noise(xz * 0.055 + vec2(uTime * 0.03, uTime * 0.017));
            col *= 0.92 + swell * 0.15;
            // 波の谷を深い青に沈めて海面の起伏を読む
            col = mix(col * vec3(0.55, 0.72, 1.05), col,
                      smoothstep(0.25, 0.75, swell));
            #ifndef CHEAP
            float swell2 = noise(xz * 0.16 - vec2(uTime * 0.05, 0.0));
            col *= 0.97 + swell2 * 0.07;
            #endif
            // ノイズ波の白い泡（同心円の木目にならないよう有機的に）
            float waveN = noise(xz * 0.26 + vec2(uTime * 0.055, uTime * 0.038)) * 0.65
                        + noise(xz * 0.72 - vec2(uTime * 0.085, 0.0)) * 0.35;
            float foamLine = smoothstep(0.66, 0.8, waveN);
            float ripple = sin(r * 0.9 - uTime * 0.9 + noise(xz * 0.09) * 4.0);
            float foamLine2 = smoothstep(0.94, 1.0, ripple * 0.5 + 0.5);
            float foamFade = 1.0 - smoothstep(48.0, 150.0, r) * 0.45;
            col = mix(col, vec3(1.0), (foamLine * 0.17 + foamLine2 * 0.06) * foamFade);
            // 細かいきらめき
            vec2 cell = floor(xz * 1.7);
            float h = hash(cell);
            float twinkle = smoothstep(0.86, 1.0, sin(uTime * 2.2 + h * 39.0) * 0.5 + 0.5);
            float sparkle = step(0.93, h) * twinkle;
            col += vec3(1.0, 0.98, 0.92) * sparkle * 0.28 * foamFade;
            // 太陽の反射路（太陽方位へ伸びる金の帯）
            vec2 sunXZ = normalize(vec2(0.52, -0.75));
            float align = max(dot(normalize(xz + vec2(0.001)), sunXZ), 0.0);
            float path = pow(align, 26.0) * smoothstep(10.0, 46.0, r);
            #ifdef CHEAP
            float glitter = 0.4;
            #else
            float glitter = noise(xz * 1.15 + vec2(0.0, uTime * 0.7))
                          * noise(xz * 2.6 - vec2(uTime * 0.5, 0.0));
            #endif
            col += uSun * path * (0.16 + smoothstep(0.3, 0.72, glitter) * 0.75);
            // 遠方は霞に溶ける
            float camDist = distance(cameraPosition, vWorld);
            col = mix(col, uHorizon, smoothstep(130.0, 260.0, camDist) * 0.3);
            col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const sea = new THREE.Mesh(new THREE.CircleGeometry(205, 64), this.seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.y = -74;
      sea.frustumCulled = false;
      this.sea = sea;
      this.scene.add(sea);
      // 海の上の帆船（統合1メッシュ、ゆっくり揺れる）
      const boatParts = [];
      const hullGeo = cachedGeo("boatHull", () => new THREE.CylinderGeometry(0.5, 0.22, 1, 10));
      const mastGeo = cachedGeo("boatMast", () => new THREE.CylinderGeometry(0.045, 0.045, 1, 8));
      // 試合画角の帯と左右余白に入る位置（北の海面）に寄せる
      const sailSpots = [[-27, -104, 8.6, 0.6, 0xff5d8f], [29, -112, 9.6, -0.8, 0x1fb2c9],
        [-6, -132, 11, 0.15, 0xffc93c], [52, -92, 7.6, -1.6, 0xff8a2e],
        [-54, -88, 7.2, 1.7, 0x6f5ff0], [-104, -40, 8.4, 1.9, 0xff5d8f],
        [108, -34, 7.8, 2.6, 0x35cf7a]];
      for (const [bx, bz, bs, ry, sailCol] of sailSpots) {
        const fx = Math.sin(ry), fz = Math.cos(ry);
        // 航跡の泡（海面に白い楕円を敷いて船を海から浮かせる）
        boatParts.push({ geo: lowSphere(), color: 0xffffff,
          matrix: partMatrix(bx - fx * bs * 0.7, -73.75, bz - fz * bs * 0.7,
            bs * 0.62, bs * 0.05, bs * 1.25, 0, ry, 0) });
        boatParts.push({ geo: hullGeo, color: 0x7a4a28,
          matrix: partMatrix(bx, -73.4, bz, bs * 0.62, bs * 0.34, bs * 1.5, 0, ry, 0) });
        boatParts.push({ geo: hullGeo, color: 0xf23d5e,
          matrix: partMatrix(bx, -73.05, bz, bs * 0.66, bs * 0.1, bs * 1.54, 0, ry, 0) });
        boatParts.push({ geo: mastGeo, color: 0x5f3a1e,
          matrix: partMatrix(bx, -73.4 + bs * 0.85, bz, bs, bs * 1.7, bs) });
        // 三角帆（潰した円錐で代用し、両面見えるように厚みを持たせる）
        const sailGeo = cachedGeo("boatSail", () => new THREE.ConeGeometry(1, 1, 12));
        boatParts.push({ geo: sailGeo, color: sailCol,
          matrix: partMatrix(bx - fx * bs * 0.34, -73.4 + bs * 0.92, bz - fz * bs * 0.34,
            bs * 0.52, bs * 1.55, bs * 0.07, 0, ry, 0) });
        boatParts.push({ geo: sailGeo, color: 0xffffff,
          matrix: partMatrix(bx + fx * bs * 0.4, -73.4 + bs * 0.68, bz + fz * bs * 0.4,
            bs * 0.34, bs * 1.05, bs * 0.06, 0, ry, 0) });
        boatParts.push({ geo: unitSphere(), color: 0xffc93c,
          matrix: partMatrix(bx, -73.4 + bs * 1.78, bz, bs * 0.09, bs * 0.09, bs * 0.09) });
        // 帆の縞と三角旗（白地に同化しない識別色）
        boatParts.push({ geo: sailGeo, color: 0xf23d5e,
          matrix: partMatrix(bx - fx * bs * 0.34, -73.4 + bs * 0.62, bz - fz * bs * 0.34,
            bs * 0.54, bs * 0.34, bs * 0.075, 0, ry, 0) });
        boatParts.push({ geo: cachedGeo("boatFlag", () => new THREE.BoxGeometry(1, 1, 1)),
          color: 0xffc93c,
          matrix: partMatrix(bx + bs * 0.16, -73.4 + bs * 1.68, bz,
            bs * 0.34, bs * 0.13, bs * 0.03, 0, ry, 0) });
      }
      this.boats = mergePartsIndexed(boatParts, naturalVertexMat(), true);
      this.boats.frustumCulled = false;
      this.boats.userData.noDepth = true;
      this.scene.add(this.boats);
    }
    // 漂う光粒（アンビエント）: 大小2層＋花びら
    {
      const makeSparkles = (N, size, color, opacity, rMin, rMax, yTop, yBot) => {
        const pos = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          const ang = Math.random() * Math.PI * 2;
          const rad = rMin + Math.random() * (rMax - rMin);
          pos.set([Math.cos(ang) * rad, yTop - Math.random() * (yTop - yBot),
            Math.sin(ang) * rad], i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({
          size, map: glowTexture(), color, transparent: true,
          opacity, depthWrite: false, blending: THREE.AdditiveBlending,
          sizeAttenuation: true }));
        pts.frustumCulled = false;
        pts.renderOrder = 2;
        this.scene.add(pts);
        return pts;
      };
      this.sparkles = makeSparkles(120, 0.34, 0xfff0c8, 0.75, 8, 40, 7, -56);
      this.sparkles2 = makeSparkles(90, 0.17, 0xffd6e7, 0.65, 6, 34, 6, -50);
      const PN = 70;
      const ppos = new Float32Array(PN * 3);
      for (let i = 0; i < PN; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 9 + Math.random() * 26;
        ppos.set([Math.cos(ang) * rad, 5 - Math.random() * 58,
          Math.sin(ang) * rad], i * 3);
      }
      const pgeo = new THREE.BufferGeometry();
      pgeo.setAttribute("position", new THREE.BufferAttribute(ppos, 3));
      this.petals = new THREE.Points(pgeo, new THREE.PointsMaterial({
        size: 0.42, map: petalTexture(), transparent: true, opacity: 0.85,
        depthWrite: false, sizeAttenuation: true }));
      this.petals.frustumCulled = false;
      this.petals.renderOrder = 2;
      this.scene.add(this.petals);
    }
    this.resetTiles();
    this.fish = this.buildDecor();
    this.spawnCats(false); // モデル到着後に refreshModels でフル造作へ
    this.applyQuality();
    this.resize(container.clientWidth || 390, container.clientHeight || 700);
    this.last = performance.now();
    const loop = (now) => {
      if (this.disposed)
        return;
      this.raf = requestAnimationFrame(loop);
      try {
        this.frame(now);
      } catch (err) {
        console.error(err);
      }
    };
    this.raf = requestAnimationFrame(loop);
    this.warmUp();
    window.__pentenStats = () => this.frameStats();
  }
  tileTexture() {
    if (this._tileTex) return this._tileTex;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const ctx = cv.getContext("2d");
    // 中央が膨らんで明るく、縁へ向けて沈むクッションの陰影
    const grad = ctx.createRadialGradient(236, 216, 36, 256, 256, 276);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.5, "#f6f2ef");
    grad.addColorStop(0.8, "#ddd4da");
    grad.addColorStop(0.94, "#c2b4be");
    grad.addColorStop(1, "#a99aa6");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // 織り目（細かい平織り＋毛羽）
    let seed = 13;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 512; y += 4) {
      ctx.fillStyle = (y / 4) % 2 ? "rgba(110,80,90,0.045)" : "rgba(255,255,255,0.32)";
      ctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 4) {
      ctx.fillStyle = (x / 4) % 2 ? "rgba(110,80,90,0.035)" : "rgba(255,255,255,0.22)";
      ctx.fillRect(x, 0, 2, 512);
    }
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = rnd() < 0.5 ? "rgba(110,80,90,0.05)" : "rgba(255,255,255,0.42)";
      ctx.fillRect(rnd() * 512, rnd() * 512, 2.2, 2.2);
    }
    // ペンギンの足あと2つ（彫り込み＋下側ハイライトで立体に）
    const footprint = (cx, cy, rot, style) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = style;
      ctx.beginPath(); ctx.ellipse(0, 26, 30, 26, 0, 0, 7); ctx.fill();
      for (const [tx, ty, tr] of [[-34, -16, -0.55], [0, -30, 0], [34, -16, 0.55]]) {
        ctx.beginPath();
        ctx.ellipse(tx, ty, 15, 34, tr, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    };
    footprint(196, 268, -0.16, "rgba(255,255,255,0.42)");
    footprint(316, 268, 0.16, "rgba(255,255,255,0.42)");
    footprint(196, 259, -0.16, "rgba(96,58,78,0.08)");
    footprint(316, 259, 0.16, "rgba(96,58,78,0.08)");
    // 縫い目のダッシュ円（2重: 白糸＋影）
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(96,58,78,0.2)";
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 14]);
    ctx.beginPath(); ctx.arc(256, 261, 208, 0, 7); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(256, 256, 208, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
    // 縁のパイピング（ハイライト＋影の2重線）
    ctx.strokeStyle = "rgba(96,58,78,0.35)";
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(256, 259, 242, 0, 7); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(256, 256, 242, 0, 7); ctx.stroke();
    this._tileTex = finishTex(new THREE.CanvasTexture(cv));
    return this._tileTex;
  }
  crackTexture() {
    if (this._crackTex) return this._crackTex;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, 512, 512);
    let seed = 41;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const branch = (x, y, a, len, width, depth) => {
      let cx = x, cy = y, ca = a;
      const segs = 3 + (rnd() * 3 | 0);
      for (let sg = 0; sg < segs; sg++) {
        const l = len / segs * (0.7 + rnd() * 0.6);
        const nx = cx + Math.cos(ca) * l, ny = cy + Math.sin(ca) * l;
        const w = Math.max(1.1, width * (1 - sg / segs * 0.75));
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = w + 2.4;
        ctx.beginPath(); ctx.moveTo(cx, cy + 4); ctx.lineTo(nx, ny + 4); ctx.stroke();
        ctx.strokeStyle = depth ? "rgba(62,30,44,0.78)" : "rgba(62,30,44,0.94)";
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nx, ny); ctx.stroke();
        if (depth < 2 && sg > 0 && rnd() < 0.72)
          branch(cx, cy, ca + (rnd() < 0.5 ? -0.8 : 0.8) + (rnd() - 0.5) * 0.4,
            len * 0.42, width * 0.55, depth + 1);
        cx = nx; cy = ny;
        ca += (rnd() - 0.5) * 0.7;
      }
    };
    for (let b = 0; b < 11; b++) {
      const ang = b / 11 * Math.PI * 2 + rnd() * 0.5;
      branch(256, 256, ang, 150 + rnd() * 78, 8.5, 0);
    }
    // 中心の陥没と粉塵
    const dent = ctx.createRadialGradient(256, 256, 2, 256, 256, 44);
    dent.addColorStop(0, "rgba(62,30,44,0.92)");
    dent.addColorStop(0.55, "rgba(62,30,44,0.45)");
    dent.addColorStop(1, "rgba(62,30,44,0)");
    ctx.fillStyle = dent;
    ctx.beginPath(); ctx.arc(256, 256, 44, 0, 7); ctx.fill();
    for (let i = 0; i < 160; i++) {
      const a = rnd() * Math.PI * 2, r = 14 + rnd() * 190;
      ctx.fillStyle = "rgba(62,30,44," + (0.14 + rnd() * 0.3) + ")";
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 1 + rnd() * 2.6, 0, 7);
      ctx.fill();
    }
    this._crackTex = finishTex(new THREE.CanvasTexture(cv));
    return this._crackTex;
  }
  buildParticles() {
    const N = 700;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const ctx = cv.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.34, map: finishTex(new THREE.CanvasTexture(cv)), vertexColors: true,
      transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true
    }));
    points.frustumCulled = false;
    points.renderOrder = 6;
    this.scene.add(points);
    this.particles = {
      points, pos, col, head: 0,
      vel: new Float32Array(N * 3), life: new Float32Array(N),
      maxLife: new Float32Array(N), grav: new Float32Array(N), drag: new Float32Array(N)
    };
    // 星型パーティクル（パンチ命中・腹すべり・優勝）
    const SN = 260;
    const spos = new Float32Array(SN * 3);
    const scol = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) spos[i * 3 + 1] = -999;
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute("position", new THREE.BufferAttribute(spos, 3));
    sgeo.setAttribute("color", new THREE.BufferAttribute(scol, 3));
    const spoints = new THREE.Points(sgeo, new THREE.PointsMaterial({
      size: 0.55, map: starTexture(), vertexColors: true, transparent: true,
      opacity: 0.98, depthWrite: false, sizeAttenuation: true,
      blending: THREE.AdditiveBlending }));
    spoints.frustumCulled = false;
    spoints.renderOrder = 7;
    this.scene.add(spoints);
    this.stars = {
      points: spoints, pos: spos, col: scol, head: 0,
      vel: new Float32Array(SN * 3), life: new Float32Array(SN),
      maxLife: new Float32Array(SN), grav: new Float32Array(SN), drag: new Float32Array(SN)
    };
    // 紙吹雪（回転する小片をインスタンスで）
    const CN = 170;
    this.confettiMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.16, 0.1),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CN);
    this.confettiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confettiMesh.visible = false;
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.renderOrder = 7;
    this.scene.add(this.confettiMesh);
    this.confetti = {
      head: 0, pos: new Float32Array(CN * 3), vel: new Float32Array(CN * 3),
      rot: new Float32Array(CN * 3), spin: new Float32Array(CN * 3),
      life: new Float32Array(CN)
    };
    {
      const zero = new THREE.Object3D();
      zero.scale.setScalar(0.0001);
      zero.position.y = -999;
      zero.updateMatrix();
      for (let i = 0; i < CN; i++) {
        this.confettiMesh.setMatrixAt(i, zero.matrix);
        this.confettiMesh.setColorAt(i, new THREE.Color(0xffffff));
      }
    }
    // 衝撃リングのプール（着地・タイル消失・脱落の水しぶき）
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 1, 40),
        new THREE.MeshBasicMaterial({
          color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
          side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      ring.renderOrder = 5;
      this.scene.add(ring);
      this.rings.push({ mesh: ring, t: 1, dur: 0.5, maxR: 2, opacity: 0.7 });
    }
    this.ringHead = 0;
  }
  burstInto(P, x, y, z, count, colors, speed, up, life, grav) {
    const c = new THREE.Color();
    for (let n = 0; n < count; n++) {
      const i = P.head;
      P.head = (P.head + 1) % P.life.length;
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      P.pos.set([x, y, z], i * 3);
      P.vel.set([Math.cos(ang) * sp, up * (0.4 + Math.random()), Math.sin(ang) * sp], i * 3);
      c.set(colors[(Math.random() * colors.length) | 0]);
      P.col.set([c.r, c.g, c.b], i * 3);
      P.life[i] = P.maxLife[i] = life * (0.6 + Math.random() * 0.8);
      P.grav[i] = grav;
      P.drag[i] = 1.6;
    }
  }
  burstStars(x, y, z, count, colors = [0xffc93c, 0xffffff, 0xff8fb5], speed = 3.4) {
    if (this.stars) this.burstInto(this.stars, x, y, z, count, colors, speed, 2.4, 0.75, -4.5);
  }
  burstConfetti(x, y, z, count, colors = [0xff5d8f, 0xffc93c, 0x63d6b8, 0xff8fb5, 0xffffff]) {
    const C = this.confetti;
    if (!C) return;
    const c = new THREE.Color();
    for (let n = 0; n < count; n++) {
      const i = C.head;
      C.head = (C.head + 1) % C.life.length;
      const ang = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 3.2;
      C.pos.set([x, y, z], i * 3);
      C.vel.set([Math.cos(ang) * sp, 3.4 + Math.random() * 3.4, Math.sin(ang) * sp], i * 3);
      C.rot.set([Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3], i * 3);
      C.spin.set([(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14], i * 3);
      C.life[i] = 1.5 + Math.random() * 1.1;
      c.set(colors[(Math.random() * colors.length) | 0]);
      this.confettiMesh.setColorAt(i, c);
    }
    if (this.confettiMesh.instanceColor)
      this.confettiMesh.instanceColor.needsUpdate = true;
  }
  ringFx(x, y, z, color = 0xffffff, maxR = 2.2, dur = 0.5, opacity = 0.65) {
    if (!this.rings) return;
    const r = this.rings[this.ringHead];
    this.ringHead = (this.ringHead + 1) % this.rings.length;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color);
    r.t = 0;
    r.dur = dur;
    r.maxR = maxR;
    r.opacity = opacity;
    r.mesh.visible = true;
  }
  flash(color, opacity = 0.35) {
    const el = document.getElementById("flash");
    if (!el) return;
    el.style.transition = "none";
    el.style.background = "radial-gradient(90% 90% at 50% 45%, transparent 30%, " + color + " 130%)";
    el.style.opacity = String(opacity);
    requestAnimationFrame(() => {
      el.style.transition = "opacity 0.55s ease-out";
      el.style.opacity = "0";
    });
  }
  burst(x, y, z, count, colors, speed = 2.4, up = 2.2, life = 0.7, grav = -5) {
    const P = this.particles;
    if (!P) return;
    const c = new THREE.Color();
    for (let n = 0; n < count; n++) {
      const i = P.head;
      P.head = (P.head + 1) % P.life.length;
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      P.pos.set([x, y, z], i * 3);
      P.vel.set([Math.cos(ang) * sp, up * (0.4 + Math.random()), Math.sin(ang) * sp], i * 3);
      c.set(colors[(Math.random() * colors.length) | 0]);
      P.col.set([c.r, c.g, c.b], i * 3);
      P.life[i] = P.maxLife[i] = life * (0.6 + Math.random() * 0.8);
      P.grav[i] = grav;
      P.drag[i] = 1.6;
    }
  }
  updateParticles(dt) {
    const P = this.particles;
    if (!P) return;
    for (let i = 0; i < P.life.length; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      if (P.life[i] <= 0) { P.pos[i * 3 + 1] = -999; continue; }
      const d = Math.max(0, 1 - P.drag[i] * dt);
      P.vel[i * 3] *= d;
      P.vel[i * 3 + 2] *= d;
      P.vel[i * 3 + 1] += P.grav[i] * dt;
      P.pos[i * 3] += P.vel[i * 3] * dt;
      P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt;
      P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
    }
    P.points.geometry.attributes.position.needsUpdate = true;
    P.points.geometry.attributes.color.needsUpdate = true;
    const S = this.stars;
    if (S) {
      for (let i = 0; i < S.life.length; i++) {
        if (S.life[i] <= 0) continue;
        S.life[i] -= dt;
        if (S.life[i] <= 0) { S.pos[i * 3 + 1] = -999; continue; }
        const d = Math.max(0, 1 - S.drag[i] * dt);
        S.vel[i * 3] *= d;
        S.vel[i * 3 + 2] *= d;
        S.vel[i * 3 + 1] += S.grav[i] * dt;
        S.pos[i * 3] += S.vel[i * 3] * dt;
        S.pos[i * 3 + 1] += S.vel[i * 3 + 1] * dt;
        S.pos[i * 3 + 2] += S.vel[i * 3 + 2] * dt;
      }
      S.points.geometry.attributes.position.needsUpdate = true;
      S.points.geometry.attributes.color.needsUpdate = true;
    }
    const C = this.confetti;
    if (C && this.confettiMesh) {
      let dirty = false;
      for (let i = 0; i < C.life.length; i++) {
        if (C.life[i] <= 0) continue;
        dirty = true;
        C.life[i] -= dt;
        C.vel[i * 3 + 1] -= 5.2 * dt;
        C.vel[i * 3 + 1] = Math.max(C.vel[i * 3 + 1], -2.1); // ひらひら落ちる
        const sway = Math.sin(performance.now() * 0.006 + i * 2.3) * 1.4 * dt;
        C.pos[i * 3] += C.vel[i * 3] * dt + sway;
        C.pos[i * 3 + 1] += C.vel[i * 3 + 1] * dt;
        C.pos[i * 3 + 2] += C.vel[i * 3 + 2] * dt;
        C.vel[i * 3] *= Math.max(0, 1 - 1.1 * dt);
        C.vel[i * 3 + 2] *= Math.max(0, 1 - 1.1 * dt);
        C.rot[i * 3] += C.spin[i * 3] * dt;
        C.rot[i * 3 + 1] += C.spin[i * 3 + 1] * dt;
        C.rot[i * 3 + 2] += C.spin[i * 3 + 2] * dt;
        this.dummy.position.set(C.pos[i * 3],
          C.life[i] <= 0 ? -999 : C.pos[i * 3 + 1], C.pos[i * 3 + 2]);
        this.dummy.rotation.set(C.rot[i * 3], C.rot[i * 3 + 1], C.rot[i * 3 + 2]);
        const sc = Math.min(1, C.life[i] * 2.5);
        this.dummy.scale.set(sc, sc, sc);
        this.dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.confettiMesh.visible = dirty;
      if (dirty) this.confettiMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.rings) {
      for (const r of this.rings) {
        if (!r.mesh.visible) continue;
        r.t += dt;
        const t = r.t / r.dur;
        if (t >= 1) { r.mesh.visible = false; continue; }
        const ease = 1 - Math.pow(1 - t, 3);
        const sc = 0.25 + ease * r.maxR;
        r.mesh.scale.set(sc, sc, sc);
        r.mesh.material.opacity = r.opacity * (1 - t) * (1 - t);
      }
    }
  }
  buildDecor() {
    const fish = new THREE.Group;
    const fishBody = ball(0.6, 0xffc93c);
    fishBody.scale.set(1.5, 0.85, 0.5);
    fishBody.material = mat(0xffc93c, { roughness: 0.35, emissive: 0x664400 });
    const tail = cone(0.48, 0.85, 0xff9d2e, -1.15, 0, 0, 4);
    tail.rotation.z = Math.PI / 2;
    tail.scale.z = 0.35;
    const finTop = cone(0.3, 0.55, 0xff9d2e, -0.1, 0.55, 0, 4);
    finTop.scale.z = 0.3;
    fish.add(fishBody, tail, finTop);
    for (const sz of [-1, 1]) {
      fish.add(ball(0.1, 0x333a45, 0.6, 0.16, sz * 0.26));
      fish.add(ball(0.035, 0xffffff, 0.64, 0.22, sz * 0.33));
      const fin = cone(0.24, 0.5, 0xffb84d, 0.05, -0.25, sz * 0.32, 4);
      fin.rotation.x = sz * 1.1;
      fin.scale.z = 0.3;
      fish.add(fin);
      for (let k = 0; k < 3; k++) {
        const stripe = ball(0.5, 0xff9d2e, 0.25 - k * 0.34, 0, sz * 0.24);
        stripe.scale.set(0.12, 0.72, 0.1);
        stripe.castShadow = false;
        fish.add(stripe);
      }
    }
    const fishGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffd94d, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    fishGlow.scale.setScalar(4.2);
    fish.add(fishGlow);
    fish.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    fish.position.set(0, 4.6, 0);
    this.scene.add(fish);
    // 背景の層構造:
    //  遠景 = 空シェーダー・虹・遠景浮島群・大きな雲スプライト・鳥の群れ
    //  中景 = 立体雲・浮島/塔（モデル）・巨大ペンギン・ペンギンバルーン・鳥
    //  近景 = 漂う結晶と岩・光粒・花びら・金の魚
    const farIslands = makeFarIslands();
    farIslands.userData.noDepth = true; // 遠景は背景深度でぼける側
    this.scene.add(farIslands);
    // 遠景シルエット円筒（山並み・ランドマーク、フォグで溶ける）
    {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(178, 178, 68, 48, 1, true),
        new THREE.MeshBasicMaterial({ map: farRingTexture(), transparent: true,
          side: THREE.BackSide, depthWrite: false }));
      ring.position.y = -36;
      ring.renderOrder = -9.6;
      ring.frustumCulled = false;
      this.farRing = ring;
      this.scene.add(ring);
    }
    // 雲: 立体雲（中景）＋高解像度スプライト（遠景・雲海）
    const cloudGroup = new THREE.Group();
    const cloudTexes = cloudTextures();
    let cloudSeed = 17;
    const crnd = () => (cloudSeed = (cloudSeed * 16807) % 2147483647) / 2147483647;
    const addSpriteCloud = (x, y, z, w, opacity, tint = 0xffffff) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTexes[(crnd() * 3) | 0], color: tint, transparent: true,
        opacity, depthWrite: false, rotation: (crnd() - 0.5) * 0.07 }));
      sp.position.set(x, y, z);
      sp.scale.set(w, w * 0.46, 1);
      sp.userData.baseX = x;
      sp.userData.baseY = y;
      sp.userData.baseOpacity = opacity;
      sp.userData.phase = crnd() * 9;
      cloudGroup.add(sp);
      return sp;
    };
    // 中景の2.5D雲平面（奥行き違いで10枚、シェーダー陰影＋
    // ドリフト速度の差でパララックス。球集合雲は使わない）
    // 試合画角の帯（北・左右余白）に主役を置き、残りは下層・
    // 横画面・タイトル周回用に散らす
    const planeSpots = [
      [-26, 4, -58, 18], [30, 7, -64, 19], [-27, -13, -42, 18], [29, -19, -50, 20],
      [-34, -40, -52, 21], [38, -48, -44, 22],
      [-2, 9, -72, 26], [-58, -18, -44, 22]
    ];
    planeSpots.forEach(([x, y, z, w], i) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.46),
        cloudPlaneMaterial(cloudTexes[i % 3], 0.97,
          y < -34 ? 0xc9a8e8 : 0xbdb2ee));
      plane.position.set(x, y, z);
      plane.userData.baseX = x;
      plane.userData.baseY = y;
      plane.userData.baseOpacity = 0.97;
      plane.userData.phase = crnd() * 9;
      plane.userData.drift = 1.4 + (70 - Math.hypot(x, z)) * 0.03;
      this.cloudPlanes.push(plane);
      this.scene.add(plane);
    });
    // 遠景の大きな雲（空の奥行き）
    for (let c = 0; c < 4; c++) {
      const ang = c / 4 * Math.PI * 2 + 0.35 + crnd() * 0.4;
      addSpriteCloud(Math.cos(ang) * 128, -4 + crnd() * 16, Math.sin(ang) * 128,
        52 + crnd() * 26, 0.66 + crnd() * 0.2, 0xeaf2ff);
    }
    // 雲海（海の上・最下層のはるか下）
    for (let c = 0; c < 6; c++) {
      const ang = crnd() * Math.PI * 2;
      const rad = 24 + crnd() * 62;
      addSpriteCloud(Math.cos(ang) * rad, -63 - crnd() * 5, Math.sin(ang) * rad,
        21 + crnd() * 17, 0.68 + crnd() * 0.24, 0xffe4f0);
    }
    this.clouds = cloudGroup;
    this.scene.add(cloudGroup);
    // アリーナ周囲を漂う結晶と小岩（近景のディテール、統合1メッシュ）
    {
      const parts = [];
      const rockGeo = cachedGeo("orbitRock", () => new THREE.IcosahedronGeometry(1, 0));
      const crystalGeo = cachedGeo("orbitCrystal", () => new THREE.OctahedronGeometry(1, 0));
      const crystalCols = [0xff5d8f, 0x1fd6a8, 0xffb81f, 0x7a5ff0, 0x1fb2f2];
      let oseed = 61;
      const ornd = () => (oseed = (oseed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 34; i++) {
        const ang = ornd() * Math.PI * 2;
        const rad = 28.5 + ornd() * 7;
        const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
        const y = 3 - ornd() * 56;
        if (i % 3 === 2) {
          const s = 0.34 + ornd() * 0.4;
          parts.push({ geo: crystalGeo, color: crystalCols[i % 5],
            matrix: partMatrix(x, y, z, s * 0.55, s * 1.5, s * 0.55,
              (ornd() - 0.5) * 0.7, ornd() * 3, (ornd() - 0.5) * 0.7) });
          parts.push({ geo: crystalGeo, color: 0xffffff,
            matrix: partMatrix(x + s * 0.3, y - s * 0.5, z, s * 0.3, s * 0.8, s * 0.3,
              0.4, 0, -0.5) });
        } else {
          const s = 0.3 + ornd() * 0.55;
          parts.push({ geo: rockGeo, color: i % 2 ? 0x8a5f40 : 0x75587e,
            matrix: partMatrix(x, y, z, s, s * 0.78, s, ornd() * 3, ornd() * 3, 0) });
          parts.push({ geo: lowSphere(), color: 0x7ed6a5,
            matrix: partMatrix(x, y + s * 0.62, z, s * 0.72, s * 0.3, s * 0.72) });
        }
      }
      this.orbitDecor = mergePartsIndexed(parts, naturalVertexMat(), true, true);
      this.orbitDecor.frustumCulled = false;
      this.orbitDecor.userData.noDepth = true;
      this.scene.add(this.orbitDecor);
    }
    // インスタンシング装飾: 雲海の綿雲(90個)と漂う花びら/星(260個)を
    // 各1ドローで置き、場面の情報量と奥行きを上げる。試合の読みやすさを
    // 邪魔しないようアリーナの外側・下側だけに散らす
    {
      let dseed = 4242;
      const drnd = () => (dseed = (dseed * 16807) % 2147483647) / 2147483647;
      const dummy = new THREE.Object3D();
      const puffGeo = cachedGeo("cloudPuff", () => new THREE.SphereGeometry(1, 10, 7));
      const puffCount = SOFTWARE_GL ? 16 : 90;
      const puffs = new THREE.InstancedMesh(puffGeo,
        addSubsurface(new THREE.MeshStandardMaterial({ color: 0xffffff,
          roughness: 1, metalness: 0, envMapIntensity: 0.35 }), 0.18), puffCount);
      puffs.userData.fullCount = puffCount;
      const puffCols = [0xffffff, 0xffe9f2, 0xe6f2ff, 0xfff3e0];
      for (let i = 0; i < puffCount; i++) {
        const ang = drnd() * Math.PI * 2;
        const rad = 30 + drnd() * 58;
        dummy.position.set(Math.cos(ang) * rad, -57 - drnd() * 12,
          Math.sin(ang) * rad);
        dummy.scale.set(3.2 + drnd() * 5.5, 1.1 + drnd() * 1.5, 2.4 + drnd() * 3.6);
        dummy.rotation.set(0, drnd() * Math.PI, 0);
        dummy.updateMatrix();
        puffs.setMatrixAt(i, dummy.matrix);
        puffs.setColorAt(i, new THREE.Color(puffCols[i % 4]));
      }
      puffs.frustumCulled = false;
      puffs.userData.noDepth = true;
      const petalGeo = cachedGeo("petalInst",
        () => new THREE.OctahedronGeometry(1, 0));
      const petalCount = SOFTWARE_GL ? 40 : 260;
      const petals = new THREE.InstancedMesh(petalGeo,
        addSubsurface(new THREE.MeshStandardMaterial({ color: 0xffffff,
          roughness: 0.72, metalness: 0, envMapIntensity: 0.5 }), 0.2), petalCount);
      petals.userData.fullCount = petalCount;
      const petalCols = [0xffb3cd, 0xffd6e7, 0xfff3b0, 0xb8ecd9, 0xffffff, 0xffc93c];
      for (let i = 0; i < petalCount; i++) {
        const ang = drnd() * Math.PI * 2;
        const rad = 25 + drnd() * 26;
        dummy.position.set(Math.cos(ang) * rad, 4 - drnd() * 58,
          Math.sin(ang) * rad);
        const sc = 0.09 + drnd() * 0.17;
        dummy.scale.set(sc, sc * (1.6 + drnd()), sc * 0.45);
        dummy.rotation.set(drnd() * 3, drnd() * 3, drnd() * 3);
        dummy.updateMatrix();
        petals.setMatrixAt(i, dummy.matrix);
        petals.setColorAt(i, new THREE.Color(petalCols[i % 6]));
      }
      petals.frustumCulled = false;
      petals.userData.noDepth = true;
      this.decorInst = new THREE.Group();
      this.decorInst.add(puffs, petals);
      this.decorPuffs = puffs;
      this.decorPetals = petals;
      this.scene.add(this.decorInst);
    }
    // インスタンシングの草: 各層の縁に沿って4ドローで生やす。
    // 風で揺れる頂点シェーダーつき。タイル面には置かず、落下視界を塞がない。
    // ソフトウェアGLでは分割数と本数だけを落とし、草そのものは残す。
    {
      const bladePos = [], bladeNor = [], bladeCol = [], bladeIdx = [];
      const bladeSegs = 2; // 束の本数と密度は維持し、1本の分割だけ減らす（草は三角形の最大要因）
      // 1インスタンスに6本の束。向きと倒れをずらして草むららしくする
      for (const [bAng, bTilt, bH] of [[0, 0.1, 1], [1.25, 0.3, 0.86],
          [2.2, 0.34, 0.82], [3.4, 0.22, 0.94], [4.3, 0.26, 0.9],
          [5.4, 0.38, 0.78]]) {
        const vBase = bladePos.length / 3;
        const ca = Math.cos(bAng), sa = Math.sin(bAng);
        for (let si = 0; si <= bladeSegs; si++) {
          const t = si / bladeSegs;
          const w = 0.07 * (1 - t * 0.86);
          const bend = t * t * (0.08 + bTilt * 0.5);
          bladePos.push(-w * ca - bend * sa, t * bH, -w * sa + bend * ca,
            w * ca - bend * sa, t * bH, w * sa + bend * ca);
          bladeNor.push(0, 0.25, 1, 0, 0.25, 1);
          const c = new THREE.Color(0x2a5e2e).lerp(new THREE.Color(0x8fbc52), t);
          bladeCol.push(c.r, c.g, c.b, c.r, c.g, c.b);
          if (si < bladeSegs) {
            const a = vBase + si * 2;
            bladeIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          }
        }
      }
      const bladeGeo = new THREE.BufferGeometry();
      bladeGeo.setAttribute("position", new THREE.Float32BufferAttribute(bladePos, 3));
      bladeGeo.setAttribute("normal", new THREE.Float32BufferAttribute(bladeNor, 3));
      bladeGeo.setAttribute("color", new THREE.Float32BufferAttribute(bladeCol, 3));
      bladeGeo.setIndex(bladeIdx);
      this.grassMat = addSubsurface(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92, metalness: 0,
        envMapIntensity: 0.38, side: THREE.DoubleSide
      }), 0.22);
      const grassPrev = this.grassMat.onBeforeCompile;
      this.grassMat.onBeforeCompile = (shader, renderer) => {
        if (grassPrev) grassPrev(shader, renderer);
        shader.uniforms.uGrassTime = { value: 0 };
        this.grassMat.userData.shader = shader;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>",
            "#include <common>\nuniform float uGrassTime;")
          .replace("#include <begin_vertex>",
            "#include <begin_vertex>\n" +
            "#ifdef USE_INSTANCING\n" +
            "float grassPhase = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.3;\n" +
            "float grassSway = sin(uGrassTime * 1.7 + grassPhase) * 0.055 * transformed.y * transformed.y;\n" +
            "transformed.x += grassSway;\n" +
            "transformed.z += grassSway * 0.55;\n" +
            "#endif");
      };
      this.grassMat.customProgramCacheKey = () => "nekoten-grass1";
      const _grassTmpColor = new THREE.Color();
      let gseed = 777;
      const grnd = () => (gseed = (gseed * 16807) % 2147483647) / 2147483647;
      const dummy = new THREE.Object3D();
      for (let layer = 0; layer < LAYERS; layer++) {
        const outer = this.game.tiles.filter((tile) =>
          tile.layer === layer && hexNorm(tile.q, tile.r) >= LAYER_RADII[layer] - 1);
        const allTiles = this.game.tiles.filter((tile) => tile.layer === layer);
        const count = SOFTWARE_GL ? 800 : 2600;
        const grass = new THREE.InstancedMesh(bladeGeo, this.grassMat, count);
        grass.userData.fullCount = count;
        for (let i = 0; i < count; i++) {
          // 外縁を厚くしつつ、タイル面にも低く生やして六角タイルの
          // 面がむき出しにならないようにする（落下視界は高さで塞がない）
          const onOuter = grnd() < 0.42;
          const pool = onOuter ? outer : allTiles;
          const tile = pool[(grnd() * pool.length) | 0];
          const c = tile; // tile.x/z は中心座標（オブジェクト生成を避ける）
          const radial = Math.hypot(c.x, c.z) || 1;
          const out = onOuter ? 0.3 + grnd() * 0.65
            : (grnd() - 0.5) * 1.35;
          const tang = (grnd() - 0.5) * (onOuter ? 1.0 : 1.35);
          dummy.position.set(
            c.x + c.x / radial * out - c.z / radial * tang,
            layerY(layer) + 0.07 + grnd() * 0.08,
            c.z + c.z / radial * out + c.x / radial * tang);
          dummy.rotation.set(
            (grnd() - 0.5) * 0.5 + c.z / radial * 0.38,
            grnd() * Math.PI * 2,
            (grnd() - 0.5) * 0.5 - c.x / radial * 0.38);
          const sc = onOuter ? 0.68 + grnd() * 0.44 : 0.4 + grnd() * 0.26;
          dummy.scale.set(0.95 + grnd() * 0.55, sc, 1);
          dummy.updateMatrix();
          grass.setMatrixAt(i, dummy.matrix);
          grass.setColorAt(i, _grassTmpColor.setHSL(
            0.27 + grnd() * 0.05, 0.38 + grnd() * 0.16, 0.36 + grnd() * 0.14));
        }
        grass.frustumCulled = false;
        grass.userData.noDepth = true; // 深度プリパスでは床の深度で足りる
        grass.castShadow = false;
        grass.receiveShadow = true;
        grass.renderOrder = 1;
        this.grassMeshes.push(grass);
        this.scene.add(grass);
      }
    }
    // 鳥（羽ばたきながら周回。翼は付け根を軸に振る）
    const birdCols = [0xffffff, 0xffd6e7, 0xcfeaff, 0xfff3d6, 0xe4dcff, 0xbfe8d8];
    for (let i = 0; i < 6; i++) {
      const bird = new THREE.Group();
      const bcol = birdCols[i % birdCols.length];
      const mkWing = (side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.1, 0.1, 0.02);
        const wingMesh = mergePartsIndexed([
          { geo: unitSphere(), color: bcol,
            matrix: partMatrix(side * 0.52, 0, 0, 0.58, 0.075, 0.27, 0, side * -0.18, 0) },
          { geo: lowSphere(), color: new THREE.Color(bcol).multiplyScalar(0.82).getHex(),
            matrix: partMatrix(side * 1.02, 0, -0.1, 0.3, 0.055, 0.19, 0, side * -0.35, 0) }
        ], naturalVertexMat());
        pivot.add(wingMesh);
        return pivot;
      };
      const wl = mkWing(-1), wr = mkWing(1);
      const bodyParts = [
        { geo: lowSphere(), color: bcol,
          matrix: partMatrix(0, 0, 0, 0.17, 0.155, 0.31) },
        { geo: lowSphere(), color: 0xfff8ee,
          matrix: partMatrix(0, -0.055, 0.07, 0.14, 0.12, 0.24) },
        { geo: lowSphere(), color: bcol,
          matrix: partMatrix(0, 0.11, 0.28, 0.145, 0.145, 0.145) },
        { geo: lowSphere(), color: 0xffc2d8,
          matrix: partMatrix(-0.1, 0.06, 0.36, 0.045, 0.04, 0.04) },
        { geo: lowSphere(), color: 0xffc2d8,
          matrix: partMatrix(0.1, 0.06, 0.36, 0.045, 0.04, 0.04) },
        { geo: cachedGeo("crestB", () => new THREE.ConeGeometry(0.05, 0.2, 8)),
          color: 0xff8fb5,
          matrix: partMatrix(0, 0.27, 0.24, 1, 1, 1, -0.5, 0, 0) },
        { geo: cachedGeo("beakB", () => new THREE.ConeGeometry(0.07, 0.26, 10)),
          color: 0xff9d2e,
          matrix: partMatrix(0, 0.09, 0.45, 1, 1, 1, Math.PI / 2) },
        { geo: lowSphere(), color: 0x333a45,
          matrix: partMatrix(-0.075, 0.16, 0.39, 0.03, 0.03, 0.03) },
        { geo: lowSphere(), color: 0x333a45,
          matrix: partMatrix(0.075, 0.16, 0.39, 0.03, 0.03, 0.03) },
        { geo: lowSphere(), color: 0xffffff,
          matrix: partMatrix(-0.085, 0.18, 0.415, 0.012, 0.012, 0.012) },
        { geo: lowSphere(), color: 0xffffff,
          matrix: partMatrix(0.065, 0.18, 0.415, 0.012, 0.012, 0.012) }
      ];
      // 尾羽3枚を扇状に
      for (const ta of [-0.42, 0, 0.42])
        bodyParts.push({ geo: lowSphere(), color: bcol,
          matrix: partMatrix(Math.sin(ta) * 0.3, 0.03, -0.42 - Math.cos(ta) * 0.08,
            0.09, 0.035, 0.3, -0.18, ta, 0) });
      const bodyB = mergePartsIndexed(bodyParts, naturalVertexMat());
      bird.add(wl, wr, bodyB);
      bird.scale.setScalar(1.3);
      bird.userData = { wl, wr, phase: Math.random() * 9,
        rad: 23 + Math.random() * 17, h: 2 + Math.random() * 12,
        speed: 0.045 + Math.random() * 0.04, dir: i % 3 === 2 ? -1 : 1 };
      bird.userData.noDepth = true;
      this.birds.push(bird);
      this.scene.add(bird);
    }
    // 遠くの鳥の群れ（V字編隊、Pointsで1ドロー）
    {
      const makeFlock = (x, y, z, scale) => {
        const N = 17;
        const pos = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          const row = Math.ceil(i / 2);
          const side = i === 0 ? 0 : (i % 2 ? 1 : -1);
          pos.set([side * row * 3.4, -row * 0.7 + (i % 3) * 0.4, -row * 2.6], i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({
          size: 4.4 * scale, map: birdSilhouetteTexture(), transparent: true,
          opacity: 0.92, depthWrite: false, sizeAttenuation: true }));
        pts.position.set(x, y, z);
        pts.frustumCulled = false;
        this.scene.add(pts);
        return pts;
      };
      this.farFlock = makeFlock(-24, 0, -82, 1.15);
      this.farFlock2 = makeFlock(30, -7, -92, 0.9);
    }
    // 手続き生成の浮島（モデル到着までの仮表示。飾り付けも付ける）
    const fallbackSpots = [[-17, -13, -50], [18, -16, -56],
      [-14, -26, -66], [15, -30, -70]];
    for (let i = 0; i < 4; i++) {
      const island = new THREE.Group;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.5, 0.7, 36), mat(16774136));
      disc.castShadow = false;
      disc.receiveShadow = false;
      island.add(disc);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.2, 24), mat(0x8a5f40));
      rock.rotation.x = Math.PI;
      rock.position.y = -1.35;
      rock.castShadow = false;
      island.add(rock);
      const pad = ball(0.62, 16752326, 0, 0.42, 0.35);
      pad.scale.y = 0.4;
      island.add(pad);
      for (const [ox, oz] of [[-0.85, -0.55], [-0.3, -0.95], [0.3, -0.95], [0.85, -0.55]]) {
        const toe = ball(0.3, 16752326, ox, 0.42, oz);
        toe.scale.y = 0.4;
        island.add(toe);
      }
      const trunk = new THREE.Mesh(
        cachedGeo("trunk", () => new THREE.CylinderGeometry(0.13, 0.18, 0.9, 12)), mat(0x9a6a44));
      trunk.position.set(1.25, 0.75, 0.9);
      trunk.castShadow = false;
      island.add(trunk);
      const leafCols = [0xffa8c8, 0x7ed6a5, 0xffc2d8, 0xa7ecd9];
      const leaf = ball(0.72, leafCols[i % 4], 1.25, 1.55, 0.9);
      leaf.scale.y = 0.85;
      const leaf2 = ball(0.48, leafCols[(i + 1) % 4], 0.85, 1.25, 1.15);
      const leaf3 = ball(0.4, leafCols[(i + 2) % 4], 1.6, 1.2, 0.65);
      island.add(leaf, leaf2, leaf3);
      const dress = islandDressing(i);
      dress.scale.setScalar(2.2);
      dress.position.y = -1.85;
      dress.rotation.y = i * 1.3;
      island.add(dress);
      if (dress.userData.spinner) this.spinners.push(dress.userData.spinner);
      island.traverse((m) => { if (m.isMesh) m.castShadow = false; });
      island.position.set(...fallbackSpots[i]);
      island.scale.setScalar(1.3);
      island.userData.baseY = island.position.y;
      island.userData.phase = i * 1.7;
      this.islands.push(island);
      this.scene.add(island);
    }
    return fish;
  }
  resetTiles() {
    this.baseColors = this.game.tiles.map((tile) => {
      const shade = [0.9, 1, 1.09][((tile.q - tile.r) % 3 + 3) % 3];
      const c = new THREE.Color(LAYER_TOP_COLORS[tile.layer] ?? 0xcccccc)
        .multiplyScalar(shade);
      const norm = hexNorm(tile.q, tile.r);
      if (norm >= LAYER_RADII[tile.layer]) c.multiplyScalar(0.94); // 外周は少し濃く
      if (norm <= 1) c.lerp(new THREE.Color(0xffffff), 0.22); // 中心は明るく
      if ((tile.q * 7 + tile.r * 13) % 17 === 0)
        c.lerp(new THREE.Color(0xfff3d6), 0.4); // たまにクリーム色のアクセント
      return c;
    });
    this.sideColors = this.game.tiles.map((tile) => {
      const shade = [0.88, 0.97, 1.05][((tile.q - tile.r) % 3 + 3) % 3];
      const c = new THREE.Color(LAYER_SIDE_COLORS[tile.layer] ?? 0x999999)
        .multiplyScalar(shade);
      if (hexNorm(tile.q, tile.r) >= LAYER_RADII[tile.layer])
        c.multiplyScalar(0.82); // 層の縁のスカートは濃く締める
      return c;
    });
    if (this.crackMesh) {
      this.crackMesh.count = 0;
      this.dangerMesh.count = 0;
      this.fxTiles = new Set();
    }
    for (const tile of this.game.tiles) {
      this.setTileMatrix(tile, tile.x, layerY(tile.layer) - 0.29, tile.z, 0, 1);
      const idx = tile.idx;
      this.tileMeshes[tile.layer].setColorAt(idx, this.sideColors[tile.id]);
      this.tileTopMeshes[tile.layer].setColorAt(idx, this.baseColors[tile.id]);
    }
    for (const mesh of [...this.tileMeshes, ...this.tileTopMeshes]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor)
        mesh.instanceColor.needsUpdate = true;
    }
    this.layerOpacity = [1, 1, 1, 1];
  }
  setTileMatrix(tile, x, y, z, rotX, scale, rotZ = 0) {
    const idx = tile.idx;
    const sc = Math.max(scale, 0.0001);
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(rotX, 0, rotZ);
    this.dummy.scale.setScalar(sc);
    this.dummy.updateMatrix();
    this.tileMeshes[tile.layer].setMatrixAt(idx, this.dummy.matrix);
    this.dummy.position.set(x, y + 0.16 * sc, z);
    this.dummy.updateMatrix();
    this.tileTopMeshes[tile.layer].setMatrixAt(idx, this.dummy.matrix);
  }
  // Blender造形の背景小物をアリーナ周囲へ。手続き生成の島と魚は差し替える。
  // 浮島には家・灯台・風車・鳥居・ピクニック・天文台の飾り付けを付け、
  // ガーランドやバルーンで中景の密度を上げる
  addPropModels() {
    this._depthHiddenDirty = true;
    if (this.propsAdded || !modelTemplates.island) return;
    this.propsAdded = true;
    this.spinners = [];
    for (const island of this.islands) this.scene.remove(island);
    this.islands = [];
    if (modelTemplates.fish) {
      this.scene.remove(this.fish);
      const wrap = new THREE.Group;
      const fish = modelTemplates.fish.clone(true);
      materialize(fish);
      fish.rotation.y = Math.PI; // モデルは-X向き、泳ぐ向き（+X）に合わせる
      fish.position.y = -0.3;
      fish.scale.setScalar(1.95);
      const fishGlow2 = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffd94d, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false }));
      fishGlow2.scale.setScalar(3.4);
      wrap.add(fishGlow2);
      wrap.add(fish);
      // 泡の軌跡
      this.fishBubbles = [];
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: bubbleTexture(), transparent: true, opacity: 0.7,
          depthWrite: false }));
        sp.scale.setScalar(0.34 + (i % 3) * 0.14);
        wrap.add(sp);
        this.fishBubbles.push({ sp, phase: i / 6 });
      }
      this.fish = wrap;
      this.scene.add(wrap);
    }
    const place = (tpl, x, y, z, s, ry = 0, bob = true) => {
      if (!tpl) return null;
      const o = tpl.clone(true);
      materialize(o);
      o.position.set(x, y, z);
      o.scale.setScalar(s);
      o.rotation.y = ry;
      mergeProp(o, tpl === modelTemplates.island);
      o.traverse((m) => {
        if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; }
      });
      this.scene.add(o);
      if (bob) {
        o.userData.baseY = y;
        o.userData.phase = Math.random() * 6;
        this.islands.push(o);
      }
      return o;
    };
    // 浮島は層の深さに合わせて階段状に。飾り付けの種類を変えて
    // どこを見ても違う景色になるようにする
    // 主役4基は試合画角の帯へ: 家+滝（左）・灯台（右）・
    // 鳥居とペンギン像（左奥）・風車+滝（右奥）。建物の正面が
    // 試合カメラ（南）を向くよう ry = -(variant*0.9+0.5)
    const islandSpots = [
      [-17, -13, -50, 3.0, -0.5, 0], [18, -16, -56, 2.8, -1.4, 1],
      [-24, -30, -78, 2.7, -3.2, 3], [25, -34, -82, 2.9, -2.3, 2],
      [-30, -42, -30, 2.6, -4.1, 4], [36, -10, -34, 2.2, -5.0, 5],
      [-40, -32, -14, 2.4, -1.4, 1], [22, -52, -44, 2.8, -0.5, 0]
    ];
    for (const [x, y, z, sc, ry, variant] of islandSpots) {
      const o = place(modelTemplates.island, x, y, z, sc, ry);
      if (!o) continue;
      const dress = islandDressing(variant);
      o.add(dress);
      if (dress.userData.spinner) this.spinners.push(dress.userData.spinner);
    }
    const towerSpots = [
      [27, -20, -46, 3.0, -0.5], [-28, -24, -44, 2.8, 0.7],
      [-34, -48, -30, 2.4, 0.3], [38, -40, 4, 2.2, -0.9]
    ];
    for (const [x, y, z, sc, ry] of towerSpots) {
      const o = place(modelTemplates.tower, x, y, z, sc, ry);
      if (!o) continue;
      const lamp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffe9a8, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false }));
      lamp.position.set(0.3, 0.82, 0.55);
      lamp.scale.setScalar(1.1);
      o.add(lamp);
    }
    // 虹は北側の背景に半透明で大きく1つ（空の虹と重ねて奥行きに）
    const propRainbow = place(modelTemplates.rainbow, 0, -27, -60, 13, 0, false);
    if (propRainbow) {
      propRainbow.traverse((m) => {
        if (m.isMesh) {
          m.material = m.material.clone();
          m.material.transparent = true;
          m.material.opacity = 0.78;
          m.material.depthWrite = false;
        }
      });
      for (const fx of [-12.5, 12.5]) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: cloudTexture(), transparent: true, opacity: 0.8,
          depthWrite: false }));
        sp.position.set(fx, -27.5, -59);
        sp.scale.set(10, 4.6, 1);
        sp.userData.baseY = -27.5;
        sp.userData.phase = Math.random() * 6;
        this.islands.push(sp);
        this.scene.add(sp);
      }
    }
    // 巨大ペンギン（遠景でゆらゆら漂う）
    const giantSpots = [
      [-24, -8, -40, 2.0, 0.4, 0], [25, -27, -62, 2.2, 1.2, 4],
      [-25, -38, 19, 2.5, 2.0, 8], [-22, -13, 14, 2.3, 2.6, 10]
    ];
    for (const [x, y, z, sc, ry, breed] of giantSpots) {
      const o = makePenguin(0, breed, false);
      o.position.set(x, y, z);
      o.scale.setScalar(sc);
      o.rotation.y = ry;
      o.userData.baseY = y;
      o.userData.phase = Math.random() * 6;
      o.userData.sway = true;
      this.islands.push(o);
      this.scene.add(o);
    }
    // ペンギンバルーン（浮島の合間に、籠つきで揺れる）
    const balloonSpots = [
      [-13, -1, -40, 0xff5d8f, 1.15], [14, -4, -46, 0x1fb2f2, 1.05],
      [-24, -18, -4, 0xffc93c, 1.15], [24, -26, -16, 0x9a7ff0, 1.0],
      [-7, 3, -58, 0x1fd6a8, 0.95], [31, -13, -36, 0xff5d8f, 1.2],
      [-33, -44, -8, 0x1fb2f2, 1.25]
    ];
    for (const [bx, by, bz, bcol, bs] of balloonSpots) {
      const balloon = makePawBalloon(bcol);
      balloon.position.set(bx, by, bz);
      balloon.scale.setScalar(bs);
      balloon.rotation.y = (bx * 0.37) % 1.2 - 0.6;
      balloon.userData.baseY = by;
      balloon.userData.phase = Math.random() * 6;
      balloon.userData.sway = true;
      this.islands.push(balloon);
      this.scene.add(balloon);
    }
    // ガーランド（島と塔の間に三角旗を張る）
    const garlands = [
      [new THREE.Vector3(-16, -8.6, -49), new THREE.Vector3(-13, -2.4, -40), 1.4],
      [new THREE.Vector3(17, -11.4, -55), new THREE.Vector3(14, -5.4, -46), 1.4],
      [new THREE.Vector3(26, -15.4, -45), new THREE.Vector3(18.6, -11.8, -54), 1.6]
    ];
    for (const [a, b, sag] of garlands) this.scene.add(makeBunting(a, b, sag));
  }
  refreshModels() {
    // ペンギンは手続き生成で最初から完成形なので作り直さない
    // （12羽＋名前プレートの再生成はタイトル表示中の長いタスクになる）
    this._depthHiddenDirty = true;
    this.addPropModels();
  }
  spawnCats(detailAll = true) {
    this._depthHiddenDirty = true;
    for (const m of this.catMeshes)
      this.scene.remove(m);
    // ブロブ影は統合インスタンスなので作り直さない
    this.catMeshes = this.game.cats.map((cat, i) => {
      const m = makeCat(i, cat.breed, cat.isLocal, false);
      // 頭上体力バーと名前プレート、被弾の赤発光シェル。
      // バーは暗い背景枠＋白（自分は金）の縁＋羽パンチ3発分の3分割目盛り。
      const isLocalCat = i === this.localIndex;
      // バー幅はペンギンスプライト幅の約60%（自分は金の枠で少しだけ大きく）。
      // 顔より幅広く被らないよう、品種ごとの実幅から決める。
      const effW = m.userData.spriteEffW ?? 1.6;
      const effH = m.userData.spriteEffH ?? 2.08;
      const frameW = effW * (isLocalCat ? 0.62 : 0.54);
      const frameH = isLocalCat ? 0.3 : 0.27;
      const fgW = frameW - 0.14;
      const fgH = frameH - 0.13;
      const bar = new THREE.Group();
      const barTex = barTexture();
      // 枠・下地・目盛りは1枚絵に焼き込み済み（描画数削減）
      const barFrame = new THREE.Sprite(new THREE.SpriteMaterial({
        map: barFrameTexture(isLocalCat), transparent: true,
        opacity: 0.97, depthWrite: false, depthTest: !isLocalCat }));
      barFrame.scale.set(frameW, frameH, 1);
      const barFg = new THREE.Sprite(new THREE.SpriteMaterial({
        map: barTex, color: 0x2fd66a, transparent: true, opacity: 0.98,
        depthWrite: false, depthTest: !isLocalCat }));
      barFg.center.set(0, 0.5);
      barFg.position.x = -fgW / 2;
      barFg.scale.set(fgW, fgH, 1);
      bar.add(barFrame, barFg);
      const stunStar = new THREE.Sprite(new THREE.SpriteMaterial({
        map: starTexture(), color: 0xffc93c, transparent: true, opacity: 0.95,
        depthWrite: false, depthTest: !isLocalCat }));
      stunStar.position.set(frameW / 2 + 0.24, 0.04, 0);
      stunStar.scale.setScalar(0.4);
      stunStar.visible = false;
      barFrame.renderOrder = 7;
      barFg.renderOrder = 9;
      stunStar.renderOrder = 10;
      bar.add(stunStar);
      bar.position.y = (effH + 0.3) / 0.68; // 毎フレーム画面上方向へ換算し直す
      bar.renderOrder = 8;
      bar.visible = false;
      m.add(bar);
      // 名前プレート: 人間席は常時、CPUペンギンは残り4羽以下で表示する
      // （終盤に誰が残っているか読めるように。序盤は12枚で潰れるため出さない）。
      // 自分は金の逆三角形の上、相手は体力バーの上。
      if (cat.name) {
        const plate = makeNameplate(cat.name, isLocalCat);
        if (!this.humanSeats.has(i)) plate.scale.multiplyScalar(0.88);
        plate.position.y = (effH + (isLocalCat ? 1.66 : 0.8)) / 0.68;
        plate.visible = false;
        m.add(plate);
        m.userData.nameplate = plate;
        m.userData.plateHuman = this.humanSeats.has(i);
      }
      const flashShell = new THREE.Mesh(unitSphere(),
        new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true,
          opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      flashShell.scale.set(0.8, 1.08, 0.8);
      flashShell.position.y = 1.02;
      flashShell.renderOrder = 7;
      flashShell.visible = false;
      m.add(flashShell);
      const flashGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xff3b30, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending }));
      flashGlow.scale.setScalar(3.0);
      flashGlow.position.y = 1.08;
      flashGlow.renderOrder = 7;
      flashGlow.visible = false;
      m.add(flashGlow);
      m.userData.hpBarW = frameW;
      m.userData.hpBar = bar;
      m.userData.hpBarFrame = barFrame;
      m.userData.hpBarFg = barFg;
      m.userData.hpBarFgW = fgW;
      m.userData.stunStar = stunStar;
      m.userData.flashShell = flashShell;
      m.userData.flashGlow = flashGlow;
      this.scene.add(m);
      return m;
    });
    const blobGeo = cachedGeo("blob", () => new THREE.CircleGeometry(0.52, 20));
    if (!this.blobMesh) {
      const alpha = new THREE.InstancedBufferAttribute(new Float32Array(12), 1);
      alpha.setUsage(THREE.DynamicDrawUsage);
      blobGeo.setAttribute("aAlpha", alpha);
      const blobMat = new THREE.MeshBasicMaterial({
        map: blobTexture(), color: 0x0c1611, transparent: true,
        opacity: 0.8, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2 });
      blobMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>",
            "#include <common>\nattribute float aAlpha;\nvarying float vBlobA;")
          .replace("#include <begin_vertex>",
            "#include <begin_vertex>\nvBlobA = aAlpha;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>",
            "#include <common>\nvarying float vBlobA;")
          .replace("#include <color_fragment>",
            "#include <color_fragment>\ndiffuseColor.a *= vBlobA;");
      };
      blobMat.customProgramCacheKey = () => "nekoten-blob1";
      this.blobMesh = new THREE.InstancedMesh(blobGeo, blobMat, 12);
      this.blobMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.blobMesh.renderOrder = 2;
      this.blobMesh.frustumCulled = false;
      this.scene.add(this.blobMesh);
    }
    this.blobShadows = this.game.cats.map(() => ({ visible: false }));
  }
  startGame(seed = Math.random() * 1e9 | 0, opts = {}) {
    this.unlockAudio();
    startLoadModels();
    this.qualityWarmUntil = performance.now() + 1800;
    this.frameTimeCount = 0;
    this.frameTimeIdx = 0;
    this.mode = opts.mode ?? "solo";
    this.localIndex = opts.localIndex ?? 0;
    this.humanSeats = new Set(opts.humans ?? [this.localIndex]);
    this.netPrev = null;
    this.netTickAt = 0;
    this.game = createGame(seed, {
      humans: opts.humans ?? null,
      localIndex: this.localIndex,
      breeds: opts.breeds ?? null,
      names: opts.names ?? null
    });
    this.resetTiles();
    this.spawnCats();
    this.started = true;
    this.resultShown = false;
    this.warnedTile = -1;
    this.accumulator = 0;
    const player = this.game.cats[this.localIndex];
    this.camPos.set(player.x * 0.3, player.y + 26, player.z + 26);
    this.shake = 0;
    this.hitstopT = 0;
    this.fovKick = 0;
    this.confettiT = 0;
    this.cb.onMessage("金色▼があなた。床が落ちる前に動いて、羽パンチで飛ばそう！", 2.3);
  }
  toTitle(breedIdx = 0) {
    this.mode = "solo";
    this.localIndex = 0;
    this.humanSeats = new Set([0]);
    this.netPrev = null;
    this.game = createGame(42, { breeds: [breedIdx, ...BOT_BREEDS.slice(1)] });
    this.game.phase = "title";
    this.started = false;
    this.resultShown = false;
    this.resetTiles();
    this.spawnCats();
  }
  setLocalBreed(breedIdx) {
    const cat = this.game.cats[this.localIndex];
    if (cat) cat.breed = breedIdx;
    const old = this.catMeshes[this.localIndex];
    if (old) {
      this.scene.remove(old);
      const m = makeCat(this.localIndex, breedIdx, true);
      m.position.copy(old.position);
      m.rotation.copy(old.rotation);
      this.scene.add(m);
      this.catMeshes[this.localIndex] = m;
    }
  }
  // 入力同期: サーバーの1 tick（50ms）分の入力を sim 3 step に適用する。
  // inputsBySeat: {席: {mx, mz, jump, punch}}（人間席全員分）、
  // aiSeats: 切断中でbot駆動に切り替える席。全クライアントが同じtickで
  // 同じ切り替えをすることが決定性の要。silentは再接続リプレイの早送り用。
  stepNetTick(inputsBySeat, aiSeats, silent = false) {
    const game = this.game;
    if (!silent) {
      this.netPrev = game.cats.map((c) => ({ x: c.x, y: c.y, z: c.z, facing: c.facing }));
      this.netTickAt = performance.now();
    }
    const ai = aiSeats instanceof Set ? aiSeats : new Set(aiSeats ?? []);
    for (const seat of this.humanSeats) {
      const cat = game.cats[seat];
      if (!cat) continue;
      if (ai.has(seat)) {
        if (cat.isHuman) {
          cat.isHuman = false;
          // AI引き継ぎ中は席ごとの性格で駆動する（人間時はプレイヤー性能）
          cat.personality = { ...(cat.botPersonality ?? PERSONALITIES[0]) };
          cat.decideT = 0;
          cat.targetTile = -1;
        }
      } else if (!cat.isHuman) {
        cat.isHuman = true;
        cat.personality = { ...PERSONALITIES[0] };
      }
    }
    const zero = { mx: 0, mz: 0, jump: false, punch: false };
    const remoteInputs = {};
    for (const seat of this.humanSeats) {
      if (!ai.has(seat)) remoteInputs[seat] = inputsBySeat[seat] ?? zero;
    }
    for (let k = 0; k < 3; k++) {
      const events = stepGame(game, zero, remoteInputs);
      if (!silent && events.length) this.handleEvents(events);
    }
    if (silent && game.phase === "done") this.showResultSoon(600);
  }
  // サーバーから終了が通知されたのに自分のsimが終わっていない場合の確定
  // （ホスト申告・時間切れ・ずれの保険）。placementsは席番号の順位配列。
  forceFinish(placements) {
    const game = this.game;
    if (game.phase === "done") return;
    if (Array.isArray(placements) && placements.length) {
      placements.forEach((seat, idx) => {
        const cat = game.cats[seat];
        if (cat && cat.placement == null) {
          cat.placement = idx + 1;
          cat.outAt = game.t;
        }
      });
    }
    const rest = game.cats.filter((c) => c.placement == null)
      .sort((a, b) => (a.layer - b.layer) || (a.id - b.id));
    let next = game.cats.reduce((m, c) => Math.max(m, c.placement ?? 0), 0) + 1;
    for (const cat of rest) {
      cat.placement = next++;
      cat.outAt = game.t;
    }
    const winner = game.cats.find((c) => c.placement === 1);
    game.winner = winner ? winner.id : null;
    game.aliveCount = Math.min(game.aliveCount, 1);
    game.phase = "done";
    this.showResultSoon(600);
  }
  setupPost() {
    // ポストの有無は性能段階。ソフトウェアGLではACES＋ビネットで色調を保つ。
    if (SOFTWARE_GL || !THREE.EffectComposer || !THREE.RenderPass ||
        !THREE.ShaderPass || !THREE.OutputPass) return;
    try {
      // ポスト経由ではキャンバスのantialiasが効かないため、レンダーターゲット側に
      // MSAAを持たせる（輪郭ジャギーの主因対策）。段階で4→2→0へ落とす
      const rt = new THREE.WebGLRenderTarget(2, 2, {
        samples: SOFTWARE_GL ? 0 : QUALITY.msaa[this.qualityLevel],
        stencilBuffer: false
      });
      this.composer = new THREE.EffectComposer(this.renderer, rt);
      this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      this.depthTarget = new THREE.WebGLRenderTarget(2, 2, {
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        depthBuffer: true, stencilBuffer: false
      });
      this.depthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking
      });
      const dofShader = {
        uniforms: {
          tDiffuse: { value: null },
          tDepth: { value: this.depthTarget.texture },
          uResolution: { value: new THREE.Vector2(1, 1) },
          uNear: { value: this.camera.near },
          uFar: { value: this.camera.far },
          uFocus: { value: 18 },
          uFocalRange: { value: 13 },
          uMaxBlur: { value: 7 }
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform sampler2D tDepth;
          uniform vec2 uResolution;
          uniform float uNear;
          uniform float uFar;
          uniform float uFocus;
          uniform float uFocalRange;
          uniform float uMaxBlur;
          varying vec2 vUv;
          float unpackDepth(vec4 rgba) {
            return dot(rgba, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0,
              1.0 / 16581375.0));
          }
          float viewDepth(vec2 uv) {
            float d = unpackDepth(texture2D(tDepth, uv));
            return (uNear * uFar) / (uFar - d * (uFar - uNear));
          }
          float cocAt(vec2 uv) {
            float depth = viewDepth(uv);
            float rel = abs(depth - uFocus) / max(uFocalRange, 0.001);
            float foreground = depth < uFocus ? 1.35 : 1.0;
            return clamp(pow(rel, 1.25) * foreground, 0.0, 1.0);
          }
          void main() {
            vec4 center = texture2D(tDiffuse, vUv);
            float coc = cocAt(vUv);
            if (coc < 0.015 || uMaxBlur < 0.05) {
              gl_FragColor = center;
              return;
            }
            vec2 px = uMaxBlur * coc / uResolution;
            vec3 sum = center.rgb;
            float weight = 1.0;
            vec2 taps[16];
            taps[0] = vec2(-0.94, -0.40); taps[1] = vec2(0.94, 0.40);
            taps[2] = vec2(-0.40, 0.94); taps[3] = vec2(0.40, -0.94);
            taps[4] = vec2(-0.70, 0.70); taps[5] = vec2(0.70, -0.70);
            taps[6] = vec2(-0.70, -0.70); taps[7] = vec2(0.70, 0.70);
            taps[8] = vec2(-0.32, -0.18); taps[9] = vec2(0.32, 0.18);
            taps[10] = vec2(-0.18, 0.32); taps[11] = vec2(0.18, -0.32);
            taps[12] = vec2(-0.52, 0.08); taps[13] = vec2(0.52, -0.08);
            taps[14] = vec2(-0.08, -0.52); taps[15] = vec2(0.08, 0.52);
            for (int i = 0; i < 16; i++) {
              vec2 uv = vUv + taps[i] * px;
              float nCoc = cocAt(uv);
              float w = 0.35 + max(coc, nCoc);
              sum += texture2D(tDiffuse, uv).rgb * w;
              weight += w;
            }
            gl_FragColor = vec4(sum / weight, center.a);
          }`
      };
      this.dofPass = new THREE.ShaderPass(dofShader);
      this.composer.addPass(this.dofPass);
      this.composer.addPass(new THREE.OutputPass());
      const gradeShader = {
        uniforms: {
          tDiffuse: { value: null },
          uTime: { value: 0 },
          uGrain: { value: 0.011 }
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uTime;
          uniform float uGrain;
          varying vec2 vUv;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          void main() {
            vec3 col = texture2D(tDiffuse, vUv).rgb;
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(luma), col, 1.055);
            col = (col - 0.5) * 1.045 + 0.5;
            col += vec3(-0.006, 0.002, 0.012) * (1.0 - smoothstep(0.0, 0.55, luma));
            col += vec3(0.014, 0.006, -0.008) * smoothstep(0.45, 1.0, luma);
            vec2 d = vUv - vec2(0.5, 0.46);
            col *= 1.0 - dot(d, d) * 0.16;
            col += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 19.0) - 0.5) * uGrain;
            gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          }`
      };
      this.gradePass = new THREE.ShaderPass(gradeShader);
      this.composer.addPass(this.gradePass);
    } catch {
      this.composer = null;
      this.dofPass = null;
      this.gradePass = null;
    }
  }
  renderScene(focus, now) {
    this.renderer.info.reset();
    if (!this.composer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const focusPoint = this._tmpVec.set(focus.x, focus.y + 0.9, focus.z);
    const targetFocus = this.camera.position.distanceTo(focusPoint);
    this.focusDistance += (targetFocus - this.focusDistance) * 0.12;
    if (this.dofPass) {
      const u = this.dofPass.uniforms;
      u.uFocus.value = this.focusDistance;
      u.uFocalRange.value = this.game.phase === "title" ? 20 : 12.5;
      // ソフトウェアGLは深度プリパスを省き、カラーグレーディングだけ残す。
      u.uMaxBlur.value = SOFTWARE_GL ? 0
        : (QUALITY.dofBlur[this.qualityLevel] ?? 0);
      // ぼかし無効の品質段階では全画面パス自体を止める
      this.dofPass.enabled = u.uMaxBlur.value > 0;
      if (u.uMaxBlur.value > 0 && this.depthTarget && this.depthMaterial) {
        // 透明/スプライトの一覧は場面構成が変わった時だけ作り直す
        // （毎フレームのtraverseと配列生成をなくす）
        if (this._depthHiddenDirty || !this._depthHidden) {
          this._depthHidden = [];
          this.scene.traverse((o) => {
            const mats = o.material
              ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
            if (o.isSprite || o.userData.noDepth
                || mats.some((m) => m.transparent))
              this._depthHidden.push(o);
          });
          this._depthHiddenDirty = false;
        }
        const hidden = this._depthHidden;
        for (const o of hidden) o.visible = false;
        const prevTarget = this.renderer.getRenderTarget();
        const prevOverride = this.scene.overrideMaterial;
        const prevBackground = this.scene.background;
        this.scene.overrideMaterial = this.depthMaterial;
        this.scene.background = null;
        this.renderer.setRenderTarget(this.depthTarget);
        this.renderer.clear();
        this.renderer.render(this.scene, this.camera);
        this.scene.overrideMaterial = prevOverride;
        this.scene.background = prevBackground;
        this.renderer.setRenderTarget(prevTarget);
        for (const o of hidden) o.visible = true;
      }
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = now * 0.001;
      this.gradePass.uniforms.uGrain.value = this.reducedMotion ? 0.003
        : SOFTWARE_GL ? 0.007 : 0.011;
    }
    this.composer.render();
  }
  qualityPixelRatio(w, h) {
    if (SOFTWARE_GL) {
      const desired = [0.55, 0.55, 0.55, 0.5, 0.44][this.qualityLevel] ?? 0.55;
      const areaCap = Math.sqrt(110000 / Math.max(1, w * h));
      return Math.min(desired, areaCap);
    }
    const level = Math.max(0, Math.min(4, this.qualityLevel));
    const cap = Math.min(window.devicePixelRatio || 1, QUALITY.pixelRatioCap[level]);
    // 横画面・大画面で画素数が暴れないよう総画素数でも頭打ちにする
    const areaCap = Math.sqrt(QUALITY.maxPixels[level] / Math.max(1, w * h));
    return Math.max(0.5, Math.min(cap, areaCap));
  }
  resize(w, h) {
    if (w <= 0 || h <= 0)
      return;
    if (this._lastResizeW === w && this._lastResizeH === h
        && this._lastResizeLevel === this.qualityLevel)
      return;
    this._lastResizeW = w;
    this._lastResizeH = h;
    this._lastResizeLevel = this.qualityLevel;
    this.renderer.setPixelRatio(this.qualityPixelRatio(w, h));
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    if (this.depthTarget) {
      const pr = this.renderer.getPixelRatio();
      const depthScale = SOFTWARE_GL ? 0.35 : 0.5;
      this.depthTarget.setSize(Math.max(2, Math.round(w * pr * depthScale)),
        Math.max(2, Math.round(h * pr * depthScale)));
    }
    if (this.dofPass) {
      const pr = this.renderer.getPixelRatio();
      this.dofPass.uniforms.uResolution.value.set(w * pr, h * pr);
    }
  }
  applyQuality() {
    const level = Math.max(0, Math.min(4, this.qualityLevel));
    this.qualityLevel = level;
    this._lastResizeLevel = -1; // 解像度を再適用させる
    const shadowSize = SOFTWARE_GL
      ? [384, 384, 384, 320, 256][level]
      : QUALITY.shadowSize[level];
    if (this.sun && this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.sun) this.sun.castShadow = true;
    if (this.composer && !SOFTWARE_GL) {
      const samples = QUALITY.msaa[level];
      if (this.composer.renderTarget1.samples !== samples) {
        for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
          rt.samples = samples;
          rt.dispose();
        }
      }
    }
    const decorScale = QUALITY.decorScale[level];
    for (const mesh of [this.decorPuffs, this.decorPetals]) {
      if (mesh?.userData.fullCount)
        mesh.count = Math.max(1, Math.round(mesh.userData.fullCount * decorScale));
    }
    const grassScale = QUALITY.grassScale[level];
    for (const grass of this.grassMeshes) {
      if (grass?.userData.fullCount)
        grass.count = Math.max(1, Math.round(grass.userData.fullCount * grassScale));
    }
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    if (w > 0 && h > 0) this.resize(w, h);
    this.qualityWarmUntil = performance.now() + 1200;
  }
  // シェーダーの事前コンパイルとテクスチャの初回アップロードを
  // タイトル表示中の空き時間に済ませ、試合開始直後のカクつきを防ぐ
  warmUp() {
    if (this._warmedUp) return;
    this._warmedUp = true;
    const run = () => {
      try {
        if (this.renderer.compileAsync)
          this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
        else
          this.renderer.compile(this.scene, this.camera);
      } catch {}
      this._depthHiddenDirty = true;
    };
    if (window.requestIdleCallback)
      window.requestIdleCallback(run, { timeout: 2000 });
    else
      window.setTimeout(run, 400);
  }
  frameStats() {
    const n = this.frameTimeCount;
    if (!n) return { frames: 0 };
    const arr = Array.from(this.frameTimes.slice(0, n)).sort((a, b) => a - b);
    const pick = (q) => arr[Math.min(n - 1, Math.floor(q * n))];
    const avg = arr.reduce((s, v) => s + v, 0) / n;
    return {
      frames: n,
      medianMs: +pick(0.5).toFixed(2),
      p95Ms: +pick(0.95).toFixed(2),
      p99Ms: +pick(0.99).toFixed(2),
      avgFps: +(1000 / avg).toFixed(1),
      longFrames50: arr.filter((v) => v > 50).length,
      qualityLevel: this.qualityLevel,
      pixelRatio: this.renderer.getPixelRatio(),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles
    };
  }
  dispose() {
    this.disposed = true;
    this.stopMusic();
    cancelAnimationFrame(this.raf);
    if (this.depthTarget) this.depthTarget.dispose();
    if (this.composer) {
      this.composer.renderTarget1?.dispose();
      this.composer.renderTarget2?.dispose();
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
  // 音響バス: se/voice/music/ui → master(0.8) → コンプレッサー → 出力。
  // うるさくならない規則: 同時8ボイス・同種2つまで、距離減衰、頻度制限、
  // ピッチ±5〜10%のばらつき、seバスに6kHzローパス。
  muted = false;
  volume = 1;
  vibrateEnabled = true;
  voices = [];
  lastSfxAt = {};
  unlockAudio() {
    try {
      if (!this.audio) {
        const AC = window.AudioContext ?? window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC;
        this.audio = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.ratio.value = 4;
        comp.attack.value = 0.003; comp.release.value = 0.15;
        comp.connect(ctx.destination);
        this.masterGain = ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.8 * this.volume;
        this.masterGain.connect(comp);
        const mkBus = (db, lowpass) => {
          const g = ctx.createGain();
          g.gain.value = Math.pow(10, db / 20);
          if (lowpass) {
            const f = ctx.createBiquadFilter();
            f.type = "lowpass"; f.frequency.value = 6000;
            g.connect(f); f.connect(this.masterGain);
          } else g.connect(this.masterGain);
          return g;
        };
        this.buses = { se: mkBus(0, true), voice: mkBus(-3), music: mkBus(-14), ui: mkBus(-6) };
      }
      if (this.audio.state === "suspended")
        this.audio.resume();
      this.startMusic(); // 解錠できたら適応音楽を開始（ミュート時は内部で止まる）
    } catch {}
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.masterGain && !this.muted)
      this.masterGain.gain.value = 0.8 * this.volume;
  }
  buzz(pattern) {
    if (!this.vibrateEnabled) return;
    try { navigator.vibrate?.(pattern); } catch {}
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.masterGain) this.masterGain.gain.value = this.muted ? 0 : 0.8 * this.volume;
    // 音楽はミュートで止め、解除で再開する（スケジューラも回さない）
    if (this.muted) this.stopMusic();
    else if (this.audio) this.startMusic();
  }
  // ---- 適応音楽: 合成BGM。残り羽数と層で密度・テンポが変わる ----
  // level0=タイトル/結果（ゆったり） 1=序盤 2=中盤（残り8羽以下）
  // 3=終盤（残り4羽以下 or 最下層） 4=最後の2羽。musicバスは-14dBで効果音より常に下。
  // 鳴る条件: 音声が解錠済み（最初のタップ以降）かつミュートでないこと。
  // 止まる条件: ミュート、タブ非表示（スケジュール停止）、dispose。
  musicState = { on: false, step: 0, nextAt: 0, timer: null, bpm: 92, level: 0 };
  musicLevel() {
    const g = this.game;
    if (!g || !this.started || g.phase === "title" || g.phase === "done")
      return 0;
    if (g.phase === "countdown") return 1;
    const player = g.cats[this.localIndex];
    if (g.aliveCount <= 2) return 4; // 最後の2羽: さらに速く密に
    if (g.aliveCount <= 4 || (player?.alive && player.layer >= LAYERS - 1))
      return 3;
    if (g.aliveCount <= 8) return 2;
    return 1;
  }
  startMusic() {
    const ms = this.musicState;
    if (ms.on || this.muted || !this.audio || !this.buses) return;
    ms.on = true;
    ms.step = 0;
    ms.bpm = 92;
    ms.nextAt = this.audio.currentTime + 0.08;
    ms.timer = setInterval(() => this.scheduleMusic(), 90);
    this.scheduleMusic();
  }
  stopMusic() {
    const ms = this.musicState;
    ms.on = false;
    if (ms.timer) { clearInterval(ms.timer); ms.timer = null; }
  }
  scheduleMusic() {
    const ms = this.musicState;
    if (!ms.on || !this.audio) return;
    if (this.muted || document.hidden) {
      // 非表示中は鳴らさず、戻ったときに追いつき再生しないよう先送りする
      ms.nextAt = Math.max(ms.nextAt, this.audio.currentTime + 0.1);
      return;
    }
    const level = this.musicLevel();
    ms.level = level;
    // C–Am–F–G。rootとコードトーン（Hz）
    const CH = [
      [130.81, 261.63, 329.63, 392.0],
      [110.0, 220.0, 261.63, 329.63],
      [87.31, 174.61, 220.0, 261.63],
      [98.0, 196.0, 246.94, 293.66]
    ];
    const BPM = [92, 104, 112, 124, 134];
    while (ms.nextAt < this.audio.currentTime + 0.3) {
      const step = ms.step, s = step % 8, bar = Math.floor(step / 8) % 4;
      if (s === 0) ms.bpm = BPM[level]; // テンポ変更は小節頭だけ
      const stepDur = 60 / ms.bpm / 2; // 8分音符
      const at = ms.nextAt;
      const [root, t1, t2, t3] = CH[bar];
      const tones = [t1, t2, t3];
      // パッド: 小節頭に柔らかく（序盤まで）
      if (s === 0 && level <= 1) {
        this.tone("music", { type: "triangle", f0: t1, dur: stepDur * 7, vol: 0.055, at });
        this.tone("music", { type: "triangle", f0: t3, dur: stepDur * 7, vol: 0.04, at });
      }
      // ベース: 序盤から。終盤は刻みを増やす
      if (level >= 1 && (s === 0 || s === 4))
        this.tone("music", { type: "sine", f0: root, dur: stepDur * 1.9, vol: 0.16, at });
      if (level >= 3 && s === 6)
        this.tone("music", { type: "sine", f0: root * 1.5, dur: stepDur * 1.4, vol: 0.12, at });
      // メロディ: ペンタトニック寄りの決定的パターン。levelで密度が上がる
      const dense = level >= 4 ? true
        : level === 0 ? s % 3 === 0
        : level === 1 ? s % 2 === 0
        : level === 2 ? s % 2 === 0 || s === 7
        : s !== 5;
      if (dense) {
        const idx = [2, 1, 0, 1, 2, 1, 2, 0][(s + bar * 3) % 8];
        const oct = (s === 6 && level >= 2) ? 2 : 1;
        this.tone("music", { type: "triangle", f0: tones[idx] * 2 * oct,
          dur: stepDur * 1.7, vol: level === 0 ? 0.11 : 0.14, at });
      }
      // アルペジオとハット: 中盤から緊張感を足す（音量は小さく）
      if (level >= 2 && s % 2 === 1) {
        this.tone("music", { type: "sine", f0: tones[s % 3] * 4,
          dur: stepDur * 0.9, vol: 0.038, at });
        this.noise("music", { dur: 0.03, vol: 0.028, type: "highpass", f0: 7000, at });
      }
      if (level >= 3 && s % 2 === 0)
        this.noise("music", { dur: 0.025, vol: 0.012, type: "highpass", f0: 8000, at });
      ms.step++;
      ms.nextAt += stepDur;
    }
  }
  // 重要な効果音・ペンギンの声の間だけ音楽を少し下げる（重なってうるさくしない）
  duckMusic(amount = 0.45, dur = 0.4) {
    try {
      if (!this.buses?.music || !this.audio) return;
      const base = Math.pow(10, -14 / 20);
      const t = this.audio.currentTime;
      const g = this.buses.music.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(base * amount, t, 0.03);
      g.setTargetAtTime(base, t + dur, 0.18);
    } catch {}
  }
  // ボイス管理: 同種2・全体8まで。超えたら古いものから止める
  claimVoice(kind, dur) {
    const now = performance.now();
    this.voices = this.voices.filter((v) => v.until > now);
    const same = this.voices.filter((v) => v.kind === kind);
    if (same.length >= 2) return false;
    if (this.voices.length >= 8) this.voices.shift();
    this.voices.push({ kind, until: now + dur * 1000 });
    return true;
  }
  // 距離減衰: 自分から遠い音は小さく、画面外級は鳴らさない
  distGain(x, y, z) {
    const me = this.game?.cats?.[this.localIndex];
    if (!me) return 1;
    const d = Math.hypot(x - me.x, (y - me.y) * 0.6, z - me.z);
    return Math.max(0, Math.min(1, 1.25 - d / 14));
  }
  tone(bus, { type = "sine", f0, f1, dur = 0.15, vol = 0.2, delay = 0, at }) {
    const ctx = this.audio, t = at ?? ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.buses[bus] || this.buses.se);
    o.start(t); o.stop(t + dur + 0.02);
  }
  noise(bus, { dur = 0.1, vol = 0.2, type = "bandpass", f0 = 1200, f1, q = 1, delay = 0, at }) {
    const ctx = this.audio, t = at ?? ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.buses[bus] || this.buses.se);
    src.start(t);
  }
  // 効果音15種＋α（WebAudio合成のみ）。opts: vol(0..1), pitch, x/y/z(距離減衰)
  sfx(name, opts = {}) {
    try {
      if (this.muted) return;
      this.unlockAudio();
      if (!this.audio || !this.buses) return;
      const def = SFX_DEFS[name];
      if (!def) return;
      // 頻度制限（ひび音は毎秒6回まで等）
      const nowMs = performance.now();
      if (def.minGap && nowMs - (this.lastSfxAt[name] || 0) < def.minGap) return;
      let vol = (opts.vol ?? 1) * def.vol;
      if (opts.x !== undefined) {
        const dg = this.distGain(opts.x, opts.y ?? 0, opts.z ?? 0);
        if (dg <= 0.02 && !def.global) return;
        vol *= dg;
      }
      if (!this.claimVoice(name, def.dur)) return;
      this.lastSfxAt[name] = nowMs;
      if (["punchHit", "stun", "outSelf", "outOther", "win", "go"].includes(name))
        this.duckMusic(name === "win" || name === "outSelf" ? 0.3 : 0.5, 0.45);
      const pitch = (opts.pitch ?? 1) * (1 + (Math.random() - 0.5) * 0.12);
      def.play(this, vol, pitch);
    } catch {}
  }
  beep(freq, dur = 0.12, type = "sine", vol = 0.12) {
    try {
      if (this.muted) return;
      this.unlockAudio();
      if (!this.audio || !this.buses) return;
      this.tone("ui", { type, f0: freq, dur, vol });
    } catch {}
  }
  // カメラシェイク trauma方式: 加算して上限1、揺れ量はtrauma²、減衰は線形
  addTrauma(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }
  // ペンギンの声シンセ: 三角波＋フォルマント用バンドパス2基の短い鳴き声。
  // kind: short(クワッ) / fall(クワー下降) / up(クワッ上昇)。個体ごとにピッチ固定。
  chirp(vol = 0.09, pitch = 1, kind = "short") {
    try {
      if (this.muted) return;
      const nowMs = performance.now();
      // 小さな背景の鳴き声は間引く。自分の落下など大きな声は常に通す
      if (nowMs - this.lastChirpAt < 240 && vol < 0.07) return;
      this.lastChirpAt = nowMs;
      this.unlockAudio();
      if (!this.audio || !this.buses) return;
      if (!this.claimVoice("chirp", 0.7)) return;
      const ctx = this.audio, t = ctx.currentTime;
      const conf = {
        short: { f0: 840, f1: 560, dur: 0.16, form: [[900, 700], [1900, 1300]] },
        fall:  { f0: 920, f1: 360, dur: 0.65, form: [[700, 420], [2100, 900]] },
        up:    { f0: 620, f1: 1020, dur: 0.42, form: [[800, 1100], [1800, 2400]] }
      }[kind] || { f0: 840, f1: 560, dur: 0.16, form: [[900, 700], [1900, 1300]] };
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(conf.f0 * pitch, t);
      o.frequency.exponentialRampToValueAtTime(conf.f1 * pitch, t + conf.dur);
      const vib = ctx.createOscillator(), vibG = ctx.createGain();
      vib.frequency.value = 11; vibG.gain.value = conf.f0 * pitch * 0.03;
      vib.connect(vibG).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + conf.dur);
      for (const [fa, fb] of conf.form) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.Q.value = 4;
        bp.frequency.setValueAtTime(fa, t);
        bp.frequency.exponentialRampToValueAtTime(fb, t + conf.dur);
        o.connect(bp).connect(g);
      }
      g.connect(this.buses.voice);
      o.start(t); o.stop(t + conf.dur + 0.02);
      vib.start(t); vib.stop(t + conf.dur + 0.02);
    } catch {}
  }
  // タイルのひび音（短いノイズを帯域通過）
  crackle(vol = 0.08) {
    this.sfx("crack", { vol: vol / 0.11 });
  }
  // 踏んだ瞬間の予告: 近くのタイルだけひび音＋粉塵（白フラッシュは描画側）
  crackFeedback(tile) {
    const player = this.game.cats[this.localIndex];
    if (!player) return;
    const dist = Math.hypot(tile.x - player.x, tile.z - player.z)
      + Math.abs(layerY(tile.layer) - player.y) * 0.6;
    if (dist > 7) return;
    this.crackle(Math.max(0.02, 0.11 - dist * 0.012));
    this.burst(tile.x, layerY(tile.layer) + 0.16, tile.z, 5,
      [0xffffff, 0xffe9a8], 1.1, 0.8, 0.4, -2.5);
  }
  showResultNow() {
    this.showResultSoon(0);
  }
  showResultSoon(delayMs) {
    if (this.resultShown)
      return;
    this.resultShown = true;
    const player = this.game.cats[this.localIndex];
    const titles = ["王冠ぺんぎん", "あと一歩ぺんぎん", "表彰台ぺんぎん", "粘りぺんぎん", "粘りぺんぎん", "粘りぺんぎん",
      "健闘ぺんぎん", "健闘ぺんぎん", "健闘ぺんぎん", "床と仲良し", "床と仲良し", "最速落下ぺんぎん"];
    // 行動データから称号を1つ（優勝/2位/パンチ最多/スタン最多/不死身/最速脱落）
    const maxPunch = Math.max(...this.game.cats.map((c) => c.punchHits || 0));
    const maxStun = Math.max(...this.game.cats.map((c) => c.stunCount || 0));
    const maxDropsTop = Math.max(...this.game.cats.filter((c) => (c.placement ?? 99) <= 4)
      .map((c) => c.drops || 0), 0);
    const playerTitle = player.placement === 1 ? "王冠ぺんぎん"
      : player.placement === 2 ? "あと一歩ぺんぎん"
      : player.placement === 12 ? "最速落下ぺんぎん"
      : (player.koCount || 0) >= 2 ? "落とし屋ぺんぎん"
      : (player.punchHits || 0) > 0 && player.punchHits === maxPunch ? "羽パンチャー"
      : (player.stunCount || 0) > 0 && player.stunCount === maxStun ? "星回しぺんぎん"
      : (player.placement ?? 99) <= 4 && player.drops === maxDropsTop && player.drops >= 3 ? "不死身ぺんぎん"
      : "粘りぺんぎん";
    const ranking = [...this.game.cats]
      .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
      .map((c) => ({
        name: c.name, breed: c.breed,
        placement: c.placement ?? null,
        isLocal: c.id === this.localIndex,
        title: c.placement ? (titles[c.placement - 1] ?? "") : "対戦中"
      }));
    const result = {
      order: player.placement ?? this.game.aliveCount,
      won: player.placement === 1,
      survivalTime: player.outAt ?? this.game.t,
      drops: player.drops,
      punchHits: player.punchHits || 0,
      punchThrown: player.punchThrown || 0,
      punchTaken: player.punchTaken || 0,
      koCount: player.koCount || 0,
      koNames: (player.koVictims || []).map((id) => this.game.cats[id]?.name ?? "").filter(Boolean),
      stunInflicted: player.stunInflicted || 0,
      maxLayer: player.maxLayer || 0,
      title: playerTitle,
      ranking
    };
    setTimeout(() => {
      if (!this.disposed)
        this.cb.onResult(result);
    }, delayMs);
  }
  handleEvents(events) {
    for (const e of events) {
      const ec = e.cat != null ? this.game.cats[e.cat] : null;
      const involvesMe = e.cat === this.localIndex || e.by === this.localIndex;
      if (e.type === "crack" && e.tile != null && this.game.tiles[e.tile])
        this.crackFeedback(this.game.tiles[e.tile]);
      if (ec && e.type === "land") {
        this.burst(ec.x, ec.y + 0.1, ec.z, 10, [0xffffff, 0xffd6e7, 0xffe9a8], 2.4, 0.9, 0.5, -2.5);
        this.ringFx(ec.x, ec.y + 0.07, ec.z, 0xffffff, 1.35, 0.4, 0.38);
        if (e.cat === this.localIndex) this.addTrauma(0.08);
        this.sfx("land", { vol: e.cat === this.localIndex ? 1 : 0.7, x: ec.x, y: ec.y, z: ec.z });
      }
      if (ec && e.type === "windup") {
        this.burst(ec.x, ec.y + 0.35, ec.z, 8, [0xffd6e7, 0xffffff], 1.2, 0.5, 0.35, -1);
        if (e.cat === this.localIndex) this.beep(440, 0.1, "triangle", 0.05);
      }
      if (ec && e.type === "recover")
        this.burst(ec.x, ec.y + 0.1, ec.z, 10, [0xffffff, 0xffe9a8], 1.8, 0.8, 0.45, -2);
      if (ec && e.type === "getup") {
        this.burst(ec.x, ec.y + 0.15, ec.z, 7, [0xffd6e7, 0xffffff], 1.4, 1.1, 0.4, -2);
        const player = this.game.cats[this.localIndex];
        const dist = player ? Math.hypot(ec.x - player.x, ec.z - player.z) : 99;
        if (e.cat === this.localIndex) {
          this.chirp(0.1, 1, "short");
          this.sfx("stunRecover", { vol: 0.8 });
        } else if (dist < 6)
          this.chirp(0.035, 0.85 + (e.cat % 5) * 0.09, "short");
      }
      if (ec && e.type === "punch") {
        // 空振りでも風切り音と足あとの軌跡
        const fx = Math.sin(ec.facing), fz = Math.cos(ec.facing);
        this.burst(ec.x + fx * 0.85, ec.y + 0.8, ec.z + fz * 0.85, 7,
          [0xffffff, 0xffd6e7], 1.5, 0.7, 0.34, -1.5);
        this.burstStars(ec.x + fx * 0.95, ec.y + 0.85, ec.z + fz * 0.95, 3,
          [0xffffff, 0xffd6e7], 1.6);
        this.sfx("punchSwing", { vol: e.cat === this.localIndex ? 1 : 0.6, x: ec.x, y: ec.y, z: ec.z });
      }
      if (ec && e.type === "punchHit") {
        // 命中点は攻撃側へ寄せて体の高さに。星と破片で顔を隠さない
        const atk = e.by != null ? this.game.cats[e.by] : null;
        let hx = ec.x, hz = ec.z;
        if (atk) {
          const dx = atk.x - ec.x, dz = atk.z - ec.z;
          const dl = Math.hypot(dx, dz) || 1;
          hx += dx / dl * 0.45; hz += dz / dl * 0.45;
        }
        this.burst(hx, ec.y + 0.62, hz, e.air ? 10 : 7,
          [0xffc93c, 0xff5d8f, 0xffffff], e.air ? 4.2 : 3.3, e.air ? 2.6 : 2.1, 0.48, -5);
        this.burstStars(hx, ec.y + 0.72, hz, 6,
          [0xffc93c, 0xff8fb5, 0xffffff], e.air ? 3.4 : 2.7);
        this.ringFx(ec.x, ec.y + 0.12, ec.z, 0xffc93c, e.air ? 2 : 1.55, 0.35, 0.55);
        this.sfx("punchHit", {
          vol: e.cat === this.localIndex ? 1.15 : e.by === this.localIndex ? 1.05 : 0.8,
          x: ec.x, y: ec.y, z: ec.z });
        if (e.cat !== this.localIndex)
          this.chirp(0.05, 0.85 + (e.cat % 5) * 0.09, "short");
        if (involvesMe) {
          this.buzz(e.by === this.localIndex ? 18 : 38);
          // 自分が当てたらtrauma+0.15、受けたら+0.30。命中時はFOV+3度
          this.addTrauma(e.by === this.localIndex ? FEEL.traumaHitMine : FEEL.traumaHitTaken);
          if (e.by === this.localIndex) this.fovKick = Math.max(this.fovKick, FEEL.fovPunchDeg / 7);
          this.flash(e.by === this.localIndex ? "rgba(255,201,60,0.55)" : "rgba(255,93,143,0.55)", 0.22);
        }
        if (e.by === this.localIndex) {
          this.chirp(0.08, e.air ? 1.55 : 1.35, "short");
          this.cb.onMessage(e.air ? "空中羽パンチ命中！大きく吹っ飛んだ！" : "羽パンチ命中！", 0.8);
        }
        if (e.cat === this.localIndex)
          this.cb.onMessage("羽パンチで吹き飛ばされた！", 0.9);
      }
      if (ec && e.type === "hpStun") {
        this.burstStars(ec.x, ec.y + 1.45, ec.z, 8,
          [0xffc93c, 0xffffff, 0xff5d8f], 2.6);
        this.ringFx(ec.x, ec.y + 0.12, ec.z, 0xff3b30, 2, 0.45, 0.6);
        this.sfx("stun", { vol: involvesMe ? 1 : 0.55, x: ec.x, y: ec.y, z: ec.z });
        if (e.cat === this.localIndex) this.chirp(0.1, 1, "fall");
        const stunSec = this.game.aliveCount <= 4 ? FEEL.hpStunLate : HP_STUN_TIME;
        if (e.cat === this.localIndex) {
          this.buzz([45, 40, 75]);
          this.addTrauma(0.3);
          this.flash("rgba(255,59,48,0.55)", 0.4);
          this.cb.onMessage(`体力が切れた！${stunSec}秒スタン！`, 1.6);
        } else if (e.by === this.localIndex) {
          this.cb.onMessage(`体力を削り切った！相手が${stunSec}秒スタン！`, 1.4);
        } else {
          // 他のペンギン同士のスタン確定は小さなフィードで知らせる（操作は邪魔しない）
          this.cb.onFeed?.({ text: `${ec.name} スタン！`, kind: "stun", breed: ec.breed });
        }
      }
      if (ec && e.type === "bump") {
        this.burst(ec.x, ec.y + 0.7, ec.z, 10, [0xffffff, 0xffc93c], 2.2, 1.6, 0.45, -4);
        if (involvesMe) {
          this.addTrauma(0.15);
          this.beep(210, 0.09, "square", 0.05);
        }
      }
      if (ec && e.type === "jump") {
        this.burst(ec.x, ec.y + 0.1, ec.z, 7, [0xffffff, 0xffd6e7], 1.7, 0.7, 0.45, -2);
        this.sfx("jump", { vol: e.cat === this.localIndex ? 1 : 0.55, x: ec.x, y: ec.y, z: ec.z });
      }
      if (ec && e.type === "pounce") {
        this.burst(ec.x, ec.y + 0.6, ec.z, 16, [0xffc93c, 0xffffff, 0xff8fb5], 3.2, 1.4, 0.5, -1.5);
        this.burstStars(ec.x, ec.y + 0.7, ec.z, 8, [0xffc93c, 0xffffff], 2.6);
        if (e.cat === this.localIndex) this.fovKick = 1;
      }
      if (ec && e.type === "hit") {
        this.burst(ec.x, ec.y + 0.9, ec.z, 22, [0xffc93c, 0xff5d8f, 0xffffff], 3.8, 2.6, 0.7, -6);
        this.burstStars(ec.x, ec.y + 1, ec.z, 14, [0xffc93c, 0xff5d8f, 0xffffff], 3.8);
        if (involvesMe) this.addTrauma(0.15);
        if (e.by === this.localIndex) this.chirp(0.07, 1.25);
      }
      if (ec && e.type === "drop") {
        if (e.cat === this.localIndex) {
          this.addTrauma(0.35);
          this.sfx("tileFall", { vol: 1.2 });
        } else this.sfx("tileFall", { vol: 0.6, x: ec.x, y: ec.y, z: ec.z });
      }
      if (ec && e.type === "eliminated") {
        this.burst(ec.x, ec.y + 1, ec.z, 34, [0xffffff, 0xc3d0ff, 0xffd6e7], 3.6, 2.6, 0.95, -3);
        this.burstStars(ec.x, ec.y + 1.1, ec.z, 12, [0xc3d0ff, 0xffffff, 0xffd6e7], 3.2);
        this.ringFx(ec.x, ec.y + 0.4, ec.z, 0xa8dcf7, 3.2, 0.7, 0.75);
        if (e.cat === this.localIndex) {
          this.buzz([60, 50, 90]);
          this.addTrauma(0.6);
          this.flash("rgba(90,140,230,0.6)", 0.42);
          this.sfx("outSelf", { vol: 1 });
          this.chirp(0.12, 1, "fall");
        } else {
          this.sfx("outOther", { vol: (e.alive ?? 9) <= 3 ? 1.1 : 0.8,
            pitch: (e.alive ?? 9) <= 3 ? 1.25 : 1 });
        }
      }
      if (ec && e.type === "win") {
        if (e.cat === this.localIndex) this.buzz([35, 45, 35, 45, 90]);
        // 優勝ヒットストップ180ms（描画を止めてから紙吹雪）
        this.hitstopT = HITSTOP_WIN;
        this.frozenNow = performance.now();
        this.addTrauma(0.3);
        this.confettiT = 3.2;
        // 紙吹雪は頭上から。顔と王冠を隠さず祝勝ポーズを見せる
        this.burst(ec.x, ec.y + 2.2, ec.z, 34,
          [0xff5d8f, 0xffc93c, 0x63d6b8, 0xffffff], 4.6, 4.6, 1.3, -6.5);
        this.burstConfetti(ec.x, ec.y + 2.7, ec.z, 80);
        this.burstStars(ec.x, ec.y + 2.3, ec.z, 18,
          [0xffc93c, 0xff8fb5, 0xffffff, 0x63d6b8], 4.4);
        this.ringFx(ec.x, ec.y + 0.1, ec.z, 0xffc93c, 4.2, 0.9, 0.85);
        this.flash("rgba(255,201,60,0.6)", 0.4);
        this.sfx("win", { vol: 1 });
        this.chirp(0.11, 0.85 + (e.cat % 5) * 0.09, "up");
      }
      // 祝勝の周回カメラ（callポーズ＋王冠）をしっかり見せてから結果へ
      if (e.type === "done") this.showResultSoon(2600);
      if (e.type === "start") {
        this.sfx("go", { vol: 1 });
        this.chirp(0.1, 1, "up");
        this.cb.onMessage("スタート！生き残れ！", 1.2);
      }
      if (e.type === "eliminated") {
        const outCat = this.game.cats[e.cat ?? -1];
        const name = outCat?.name ?? "";
        const koCat = e.koBy != null && e.koBy >= 0 ? this.game.cats[e.koBy] : null;
        // 脱落は毎回小さなフィードで流す。自分が落とした時は金チップ。
        if (e.cat !== this.localIndex) {
          this.cb.onFeed?.({
            text: e.koBy === this.localIndex ? `${name}を落とした！`
              : koCat ? `${koCat.name}が${name}を落とした`
              : `${name} 脱落・${e.placement}位`,
            kind: e.koBy === this.localIndex ? "ko" : "out",
            breed: outCat?.breed ?? 0
          });
        }
        // 節目（6/4/2羽）はルール変化と一緒に大きく知らせる。
        // 自分が脱落して節目になった時は順位表示を優先し、節目はフィードへ。
        const milestone = e.alive === 6 ? "残り6羽！床が抜けるのが速くなる！"
          : e.alive === 4 ? "残り4羽！体力はもう回復しない！"
          : e.alive === 2 ? "最後の2羽！決着間近！" : null;
        if (milestone && e.cat !== this.localIndex) {
          this.cb.onMessage(milestone, 2.0, "milestone");
          this.sfx("count", { vol: e.alive === 2 ? 1 : 0.9,
            pitch: e.alive === 2 ? 1.5 : e.alive === 4 ? 1.3 : 1.15 });
        } else if (milestone) {
          const feedText = e.alive === 6 ? "残り6羽！床が速く抜ける"
            : e.alive === 4 ? "残り4羽！回復なし" : "最後の2羽！";
          this.cb.onFeed?.({ text: feedText, kind: "milestone", breed: outCat?.breed ?? 0 });
        } else if (e.koBy === this.localIndex && e.cat !== this.localIndex) {
          this.cb.onMessage(`${name}を落とした！残り${e.alive}羽`, 1.3, "ko");
          this.chirp(0.09, 1.4, "up");
        } else if (e.cat !== this.localIndex && e.alive === 3) {
          this.cb.onMessage("残り3羽！あと少し！", 1.4, "milestone");
          this.sfx("count", { vol: 0.9, pitch: 1.4 });
        }
      }
      if (e.type === "win" && e.cat !== this.localIndex) {
        const name = this.game.cats[e.cat ?? -1]?.name ?? "";
        this.cb.onMessage(`${name}の優勝！`, 1.6);
      }
      if (e.cat !== this.localIndex)
        continue;
      if (e.type === "jump") {}
      if (e.type === "pounce") {
        this.beep(880, 0.14, "triangle", 0.09);
        this.cb.onMessage("腹すべり！", 0.7);
      }
      if (e.type === "hit") {
        this.beep(160, 0.2, "square", 0.08);
        this.cb.onMessage("吹き飛ばされた！", 0.9);
      }
      if (e.type === "drop") {
        this.cb.onMessage((e.layer ?? 0) >= LAYERS - 1 ? "最終層！落ちたら終わり！" : "下の層へ！", 1.1);
      }
      if (e.type === "eliminated") {
        this.cb.onMessage(e.placement + "位で脱落…観戦しよう", 1.8);
        // 落ちる自分の姿を少し見せてから観戦カメラへ渡す（いきなり跳ばない）。
        // 長いと空の床だけを見る時間が増えるため、短めに渡す。
        this.specDelayUntil = performance.now() + 850;
        this.cb.onSpectate?.(e.placement);
      }
      if (e.type === "win") {
        this.cb.onMessage("優勝！黄金の小魚ゲット！", 2.4);
        this.showResultSoon(2600);
      }
    }
  }
  frame(nowRaw) {
    const rawDt = (nowRaw - this.last) / 1000;
    const frameDt = Math.min(0.1, rawDt);
    this.last = nowRaw;
    // 適応品質: 平均FPSではなくフレーム時間のp95で判定する。
    // 悪化したら1段だけ下げて3秒待ち、安定が2回続いたら1段上げて8秒待つ
    // （頻繁な切り替えで画質がちらつかないようにする）
    const nowMs = performance.now();
    if (rawDt > 0.001 && rawDt < 2 && nowMs > this.qualityWarmUntil
        && !document.hidden) {
      this.frameTimes[this.frameTimeIdx] = rawDt * 1000;
      this.frameTimeIdx = (this.frameTimeIdx + 1) % this.frameTimes.length;
      if (this.frameTimeCount < this.frameTimes.length) this.frameTimeCount++;
      this.frameAcc += rawDt;
      this.frameCount++;
      this.qualityT += frameDt;
      if ((this.qualityT > 1.6 && this.frameCount >= 60)
          || this.frameAcc > 1.2) {
        const avgFps = this.frameCount / Math.max(this.frameAcc, 0.001);
        const sorted = Array.from(
          this.frameTimes.slice(0, this.frameTimeCount)).sort((a, b) => a - b);
        const p95 = sorted[Math.min(sorted.length - 1,
          Math.floor(0.95 * sorted.length))] || 16.7;
        this.qualityT = 0;
        this.frameAcc = 0;
        this.frameCount = 0;
        const minQuality = SOFTWARE_GL ? 2 : 0;
        if (nowMs >= this.qualityCooldownUntil) {
          if ((p95 > 21 || avgFps < 47) && this.qualityLevel < 4) {
            this.qualityLevel++;
            this.qualityGoodWindows = 0;
            // 極端に重い時は待たずに次の段階へ（発熱・低性能機の救済）
            this.qualityCooldownUntil = nowMs + (p95 > 60 ? 700 : 3000);
            this.applyQuality();
          } else if (p95 < 13.8 && avgFps > 57
              && this.qualityLevel > minQuality) {
            if (++this.qualityGoodWindows >= 2) {
              this.qualityLevel--;
              this.qualityGoodWindows = 0;
              this.qualityCooldownUntil = nowMs + 8000;
              this.applyQuality();
            }
          } else {
            this.qualityGoodWindows = 0;
          }
        }
      }
    }
    // ヒットストップ中はアニメーション時刻を凍結する（カメラの揺れだけ続ける）
    if (this.hitstopT > 0)
      this.hitstopT = Math.max(0, this.hitstopT - rawDt);
    const now = this.hitstopT > 0 ? this.frozenNow : nowRaw;
    const animDt = this.hitstopT > 0 ? 0 : frameDt;
    const game = this.game;
    if (this.started && game.phase !== "title" && this.mode === "net") {
      // 入力同期: サーバーtickが届いた分だけ決定的simを進める。
      // 演出ヒットストップ中もtick適用は止めない（全員とずれるため）。
      if (this.netDriver) this.netDriver();
    } else if (this.hitstopT > 0) {
      // 停止中はシミュレーションも補間も進めない
    } else if (this.pausedBySettings && this.mode === "solo") {
      // ひとりで遊ぶ時は設定を開いている間ポーズ（対戦は止められない）
      this.accumulator = 0;
    } else if (this.started && game.phase !== "title") {
      const m = Math.hypot(this.input.mx, this.input.mz);
      const merged = this._mergedInput;
      merged.mx = m > 1 ? this.input.mx / m : this.input.mx;
      merged.mz = m > 1 ? this.input.mz / m : this.input.mz;
      merged.jump = this.input.jump;
      merged.punch = this.input.punch;
      this.accumulator += frameDt;
      let guard = 0;
      while (this.accumulator >= DT && guard++ < 8) {
        this.handleEvents(stepGame(game, merged, null));
        this.accumulator -= DT;
      }
      if (guard >= 8)
        this.accumulator = 0;
    }
    let tilesDirty = false;
    let colorsDirty = false;
    let fxSlot = 0; // ひび/危険リングは割れているタイル分だけ詰めて描く
    const dirtyLayers = this._dirtyLayers;
    dirtyLayers.clear();
    for (const tile of game.tiles) {
      if (tile.state === "cracking") {
        const total = tile.crackTotal || 2;
        const age = Math.max(0, total - tile.crackT);
        const remain = Math.max(0, Math.min(1, tile.crackT / total)); // 残り割合
        const urgency = 1 - remain;
        // 予告4段階（残り割合で判定。終盤短縮でも追随）:
        // 0:踏んだ瞬間 白フラッシュ＋沈み / 1:ひび＋琥珀・脈動2Hz /
        // 2:橙＋震え開始・脈動4Hz / 3:赤橙・脈動6Hz・震え最大
        const stage = age < 0.15 ? 0 : remain > 0.5 ? 1 : remain > 0.2 ? 2 : 3;
        const pulseHz = [0, 2, 4, 6][stage];
        const pulseAmp = [0, 0.08, 0.11, 0.15][stage];
        const pulse = pulseHz ? Math.sin(now * 0.001 * pulseHz * Math.PI * 2 + tile.id) * pulseAmp : 0;
        const shakeAmp = stage < 2 ? 0
          : stage === 2 ? 0.018 + (0.5 - remain) / 0.3 * 0.035  // 0.01→0.03タイル
          : 0.089;                                              // 0.05タイル
        const sink = (stage === 0 ? 0.07 * Math.sin(age / 0.15 * Math.PI) : 0)
          + urgency * urgency * 0.13;
        const shrink = 1 - urgency * 0.07;
        this.setTileMatrix(tile,
          tile.x + Math.sin(now * 0.113 + tile.id * 3.1) * shakeAmp,
          layerY(tile.layer) - 0.29 - sink,
          tile.z + Math.cos(now * 0.127 + tile.id * 1.7) * shakeAmp,
          Math.sin(now * 0.07 + tile.id) * urgency * 0.05, shrink,
          Math.cos(now * 0.08 + tile.id * 2.3) * urgency * 0.05);
        const idx = tile.idx;
        const whiteFlash = stage === 0 ? (1 - age / 0.15) * 0.55 : 0;
        // 色: 層色→琥珀(stage1)→橙(stage2)→赤橙(stage3)。脈動で明度も揺らす
        const warnColor = stage === 3 ? 0xff4a1f : stage === 2 ? 0xff7a1f : 0xff9a1f;
        const warnAmt = stage === 0 ? 0
          : stage === 1 ? 0.18 + (0.92 - remain) / 0.42 * 0.42
          : stage === 2 ? 0.6 + (0.5 - remain) / 0.3 * 0.2
          : 0.75 + (0.2 - remain) / 0.2 * 0.25;
        this.tmpColor.copy(this.baseColors[tile.id])
          .lerp(this._tmpColor2.set(warnColor), Math.min(1, warnAmt))
          .multiplyScalar(1 + pulse)
          .lerp(this._tmpColor3.set(0xffffff), whiteFlash);
        this.tileTopMeshes[tile.layer].setColorAt(idx, this.tmpColor);
        this.tmpColor.copy(this.sideColors[tile.id])
          .lerp(this._tmpColor2.set(warnColor), Math.min(1, warnAmt * 0.85))
          .multiplyScalar(1 + pulse * 0.7)
          .lerp(this._tmpColor3.set(0xffffff), whiteFlash * 0.8);
        this.tileMeshes[tile.layer].setColorAt(idx, this.tmpColor);
        // ひびデカールは進行とともに広がり、危険リングはstage2から脈動する
        dirtyLayers.add(tile.layer);
        if (this.crackMesh) {
          this.fxTiles.add(tile.id);
          const slot = fxSlot++;
          const crackScale = 0.35 + urgency * 0.85;
          this.dummy.position.set(tile.x, layerY(tile.layer) + 0.075 - sink, tile.z);
          this.dummy.rotation.set(0, (tile.id * 2.399) % (Math.PI * 2), 0);
          this.dummy.scale.set(crackScale, 1, crackScale);
          this.dummy.updateMatrix();
          this.crackMesh.setMatrixAt(slot, this.dummy.matrix);
          const dangerT = THREE.MathUtils.clamp((urgency - 0.32) / 0.68, 0, 1);
          const ringPulse = dangerT > 0
            ? (0.92 + Math.sin(now * 0.001 * pulseHz * Math.PI * 2 + tile.id) * 0.13) : 0.0001;
          this.dummy.position.y += 0.012;
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(ringPulse, 1, ringPulse);
          this.dummy.updateMatrix();
          this.dangerMesh.setMatrixAt(slot, this.dummy.matrix);
          this.dangerMesh.setColorAt(slot,
            this.tmpColor.set(0xffc93c).lerp(this._tmpColor2.set(0xff3b30), dangerT));
          if (this.dangerMesh.instanceColor)
            this.dangerMesh.instanceColor.needsUpdate = true;
        }
        tilesDirty = true;
        colorsDirty = true;
      } else if (tile.state === "gone" && tile.goneAt !== null) {
        const age = game.t - tile.goneAt;
        if (this.fxTiles && this.fxTiles.has(tile.id)) {
          this.fxTiles.delete(tile.id);
          // 抜けた瞬間の破片と衝撃リング
          const layerCol = LAYER_TOP_COLORS[tile.layer] ?? 0xffffff;
          this.burst(tile.x, layerY(tile.layer) + 0.1, tile.z, 6,
            [layerCol, 0xffffff, 0xffd6e7], 1.9, 1.2, 0.5, -5);
          this.sfx("tileFall", { vol: 0.7, x: tile.x, y: layerY(tile.layer), z: tile.z });
          this.ringFx(tile.x, layerY(tile.layer) + 0.08, tile.z, 0xffffff, 1.7, 0.48, 0.45);
        }
        if (age < 1.5) {
          const dir = tile.id % 2 ? 1 : -1;
          this.setTileMatrix(tile,
            tile.x + Math.sin(tile.id * 7.3) * age * 0.7,
            layerY(tile.layer) - 0.29 - age * age * 7.5,
            tile.z + Math.cos(tile.id * 5.1) * age * 0.7,
            age * 2.1 * dir, Math.max(0.001, 1 - age / 1.5), age * 1.3 * dir);
          tilesDirty = true;
          dirtyLayers.add(tile.layer);
        }
      }
    }
    if (this.crackMesh) {
      const fxChanged = this.crackMesh.count !== fxSlot;
      this.crackMesh.count = fxSlot;
      this.dangerMesh.count = fxSlot;
      if (fxSlot > 0 || fxChanged) {
        this.crackMesh.instanceMatrix.needsUpdate = true;
        this.dangerMesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (tilesDirty) {
      // 変化した層のバッファだけGPUへ送る（全層送信を避ける）
      for (const layer of dirtyLayers) {
        this.tileMeshes[layer].instanceMatrix.needsUpdate = true;
        this.tileTopMeshes[layer].instanceMatrix.needsUpdate = true;
      }
    }
    if (colorsDirty)
      for (const layer of dirtyLayers)
        for (const mesh of [this.tileMeshes[layer], this.tileTopMeshes[layer]])
          if (mesh.instanceColor)
            mesh.instanceColor.needsUpdate = true;
    // 装飾アニメーション
    // 黄金の魚はアリーナの奥側（カメラと反対側）の弧だけを往復する。
    // 全周回だと手前を横切る瞬間に大きな体が試合画面を塞いでしまう
    const fishSway = Math.sin(now * 0.00016);
    const fishAng = -Math.PI / 2 + fishSway * 1.22;
    const fishY = 4.9 + Math.sin(now * 0.0022) * 0.4;
    this.fish.position.set(Math.cos(fishAng) * 14.5, fishY,
      Math.sin(fishAng) * 14.5);
    // 進行方向へ頭を向ける（折り返しでは滑らかに向き直る）
    const fishDir = Math.cos(now * 0.00016) >= 0 ? 1 : -1;
    const fishVx = -Math.sin(fishAng) * fishDir;
    const fishVz = Math.cos(fishAng) * fishDir;
    const fishYaw = Math.atan2(-fishVz, fishVx);
    if (this.fishYaw === undefined) this.fishYaw = fishYaw;
    let fishDyaw = fishYaw - this.fishYaw;
    while (fishDyaw > Math.PI) fishDyaw -= Math.PI * 2;
    while (fishDyaw < -Math.PI) fishDyaw += Math.PI * 2;
    this.fishYaw += fishDyaw * Math.min(1, frameDt * 2.2);
    this.fish.rotation.y = this.fishYaw;
    this.fish.rotation.z = Math.sin(now * 0.004) * 0.14;
    if (this.clouds) {
      this.clouds.rotation.y = now * 0.000008;
      for (const sp of this.clouds.children) {
        sp.position.x = sp.userData.baseX +
          Math.sin(now * 0.00012 + sp.userData.phase) * 2.2;
        if (sp.userData.baseY !== undefined)
          sp.position.y = sp.userData.baseY +
            Math.sin(now * 0.00042 + sp.userData.phase * 1.7) * 0.55;
      }
    }
    for (const plane of this.cloudPlanes) {
      plane.quaternion.copy(this.camera.quaternion);
      plane.position.x = plane.userData.baseX +
        Math.sin(now * 0.0001 + plane.userData.phase) * plane.userData.drift;
      plane.position.y = plane.userData.baseY +
        Math.sin(now * 0.00038 + plane.userData.phase * 1.7) * 0.6;
    }
    if (this.farRing) this.farRing.rotation.y = now * 0.0000008;
    if (this.sparkles) {
      this.sparkles.rotation.y = now * 0.00002;
      this.sparkles.material.opacity = 0.55 + Math.sin(now * 0.0016) * 0.25;
    }
    if (this.sparkles2) {
      this.sparkles2.rotation.y = -now * 0.000016;
      this.sparkles2.material.opacity = 0.45 + Math.sin(now * 0.0021 + 2) * 0.22;
    }
    if (this.petals) {
      this.petals.rotation.y = now * 0.00003;
      this.petals.position.y = Math.sin(now * 0.0006) * 0.8;
    }
    if (this.seaMat) this.seaMat.uniforms.uTime.value = now * 0.001;
    if (_waterfallTex) _waterfallTex.offset.y = -(now * 0.00032 % 1);
    for (const spinner of this.spinners)
      spinner.rotation.z += frameDt * (spinner.userData.spinSpeed ?? 0.9);
    if (this.orbitDecor) {
      this.orbitDecor.rotation.y = now * 0.000028;
      this.orbitDecor.position.y = Math.sin(now * 0.00045) * 0.45;
    }
    if (this.boats) {
      this.boats.position.y = Math.sin(now * 0.0008) * 0.35;
      this.boats.rotation.z = Math.sin(now * 0.00055) * 0.004;
    }
    if (this.farFlock) {
      this.farFlock.position.x = -24 + Math.sin(now * 0.00005) * 9;
      this.farFlock.position.y = 0 + Math.sin(now * 0.0007) * 1.6;
    }
    if (this.farFlock2) {
      this.farFlock2.position.x = 30 - Math.sin(now * 0.00004 + 2) * 8;
      this.farFlock2.position.y = -7 + Math.cos(now * 0.0006) * 1.4;
    }
    for (const b of this.fishBubbles) {
      const t = (now * 0.00022 + b.phase) % 1;
      b.sp.position.set(-1.15 - t * 2.4, 0.25 + t * 1.15 + Math.sin(now * 0.004 + b.phase * 9) * 0.08,
        Math.sin(b.phase * 12) * 0.22);
      b.sp.material.opacity = 0.72 * (1 - t);
    }
    for (const island of this.islands) {
      island.position.y = island.userData.baseY + Math.sin(now * 0.0007 + island.userData.phase) * 0.45;
      if (island.userData.sway) {
        island.rotation.z = Math.sin(now * 0.0009 + island.userData.phase) * 0.07;
        island.rotation.x = Math.cos(now * 0.00074 + island.userData.phase) * 0.045;
      }
    }
    for (const bird of this.birds) {
      const u = bird.userData;
      const a = now * 0.001 * u.speed * 10 * u.dir + u.phase;
      bird.position.set(Math.cos(a) * u.rad, u.h + Math.sin(now * 0.0016 + u.phase) * 1.1, Math.sin(a) * u.rad);
      bird.rotation.y = -a + (u.dir < 0 ? Math.PI : 0);
      bird.rotation.z = u.dir * 0.14;
      const flap = Math.sin(now * 0.02 + u.phase * 3) * 0.72;
      u.wl.rotation.z = -(0.16 + flap);
      u.wr.rotation.z = 0.16 + flap;
    }
    // 紙吹雪の継続噴射
    if (this.confettiT > 0) {
      this.confettiT -= frameDt;
      const winner = game.cats.find((c) => c.placement === 1) ?? game.cats[this.localIndex];
      if (winner && Math.random() < 0.8) {
        this.burstConfetti(
          winner.x + (Math.random() - 0.5) * 4, winner.y + 3.4,
          winner.z + (Math.random() - 0.5) * 4, 4);
        this.burst(winner.x + (Math.random() - 0.5) * 3, winner.y + 3.2, winner.z + (Math.random() - 0.5) * 3,
          3, [0xff5d8f, 0xffc93c, 0x63d6b8, 0xff8fb5, 0xffffff], 1.2, 0.4, 1.5, -4.2);
      }
    }
    if (Math.random() < 0.3) {
      const focusCat = game.cats[this.localIndex];
      this.burst(
        focusCat.x + (Math.random() - 0.5) * 16,
        focusCat.y + Math.random() * 4,
        focusCat.z + (Math.random() - 0.5) * 16,
        1, [0xfff3b0, 0xffffff, 0xffd6e7], 0.25, 0.35, 1.8, 0.25);
    }
    if (this.decorInst) {
      this.decorInst.rotation.y = now * 0.000008;
      if (this.decorPetals)
        this.decorPetals.position.y = Math.sin(now * 0.00045) * 0.55;
      this.decorInst.visible = true;
    }
    if (this.grassMat?.userData.shader)
      this.grassMat.userData.shader.uniforms.uGrassTime.value = now * 0.001;
    this.updateParticles(frameDt);
    game.cats.forEach((cat, i) => {
      const mesh = this.catMeshes[i];
      if (!mesh)
        return;
      // net時はsimが20Hz更新なので、前tick位置から50msかけて補間する
      const prev = this.mode === "net" ? this.netPrev?.[i] : null;
      let targetYaw = cat.facing;
      if (prev) {
        const a = Math.min(1, Math.max(0, (nowRaw - this.netTickAt) / 50));
        mesh.position.set(
          prev.x + (cat.x - prev.x) * a,
          prev.y + (cat.y - prev.y) * a,
          prev.z + (cat.z - prev.z) * a);
        let da = cat.facing - prev.facing;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        targetYaw = prev.facing + da * a;
      } else {
        mesh.position.set(cat.x, cat.y, cat.z);
      }
      // 体の向きは即時スナップさせず、ペンギンらしい速さで追従させる
      // （判定用のcat.facingはsim側のまま。見た目だけ平滑化）
      {
        const u0 = mesh.userData;
        if (u0.yawSm === undefined) { u0.yawSm = targetYaw; u0.yawVel = 0; }
        let da = targetYaw - u0.yawSm;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const rate = cat.grounded ? 15 : 9;
        const step = da * (1 - Math.exp(-rate * Math.max(frameDt, 0.001)));
        u0.yawSm += step;
        const instVel = step / Math.max(frameDt, 0.001);
        u0.yawVel = (u0.yawVel || 0) + (instVel - (u0.yawVel || 0)) * Math.min(1, frameDt * 10);
        mesh.rotation.y = u0.yawSm;
      }
      if (game.phase === "done" && cat.placement === 1) {
        // 優勝ペンギンは周回カメラへ顔を向ける（callポーズの顔が見えるように）。
        // 向きは毎フレームcat.facingへ戻されるため、専用の平滑値を保持する
        const u0 = mesh.userData;
        u0.winYaw ??= mesh.rotation.y;
        const want = Math.atan2(this.camera.position.x - cat.x,
          this.camera.position.z - cat.z);
        let da = want - u0.winYaw;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        u0.winYaw += da * Math.min(1, frameDt * 3.5);
        mesh.rotation.y = u0.winYaw;
        u0.yawSm = u0.winYaw; u0.yawVel = 0;
      }
      mesh.visible = cat.alive || cat.y > layerY(LAYERS - 1) - 6;
      const { bodyG, headG, ears, eyes, lids, mouthO, tongue, legs, tailSegs, marker, crown, baseScale = 1, baseY = 0 } = mesh.userData;
      if (crown) crown.visible = game.phase === "done" && cat.placement === 1;
      const speed = Math.hypot(cat.vx, cat.vz);
      const running = cat.grounded && speed > 0.5;
      const falling = !cat.grounded && cat.vy < -3.5;
      const stunned = (cat.hpStun ?? 0) > 0 || cat.stun > 0;
      const winnerPose = game.phase === "done" && cat.placement === 1;
      const u = mesh.userData;
      // 待機の仕草: 地面で静止が続いたときだけ。カウントダウンとタイトルは
      // 短い静止でも出して、開始前からペンギンらしく見せる。移動で即消える。
      const idleStill = cat.alive && cat.grounded && speed < 0.4
        && !stunned && !winnerPose && cat.punchT <= 0
        && (cat.hitFlash ?? 0) <= 0
        && game.tiles[cat.groundTile]?.state !== "cracking";
      u.idleTime = idleStill ? (u.idleTime || 0) + animDt : 0;
      const gestureWait = game.phase === "title" || game.phase === "countdown"
        ? 0.45 : 1.6;
      u.gesture = idleStill && u.idleTime > gestureWait
        && game.phase !== "done" ? idleGesture(now, i, cat.trait) : null;
      // 歩様の位相は速度で進める（速いほど歩幅と回転数が増える）。
      // 停止時は位相を止めて脚を滑らかに畳む
      u.animPhase ??= i * 1.37;
      u.runBlend ??= 0;
      u.runBlend += ((running ? 1 : 0) - u.runBlend) * Math.min(1, animDt * 9);
      if (running) u.animPhase += animDt * (7 + Math.min(speed, 7) * 1.55);
      const ph = u.animPhase;
      const stride = (0.5 + Math.min(speed, 7) * 0.055) * u.runBlend;
      // パンチ: 溜め→振り抜き→戻りの3段（等速の往復にしない）
      let punchSwing = 0, punchWind = 0;
      if (cat.punchT > 0) {
        const pp = 1 - cat.punchT / PUNCH_TIME;
        if (pp < 0.22) punchWind = Math.sin(pp / 0.22 * Math.PI * 0.5);
        else if (pp < 0.48) punchSwing = Math.sin((pp - 0.22) / 0.26 * Math.PI * 0.5);
        else punchSwing = Math.cos((pp - 0.48) / 0.52 * Math.PI * 0.5);
      }
      legs.forEach((leg, li) => {
        // 対角の脚が組になるトロット。後脚は少し遅れて追随する
        const legPh = ph + (li === 0 || li === 3 ? 0 : Math.PI) + (li >= 2 ? 0.45 : 0);
        if (winnerPose) {
          leg.rotation.x = li < 2
            ? -2.5 + Math.sin(now * 0.011 + li * Math.PI) * 0.45
            : Math.sin(now * 0.011 + li) * 0.25;
          leg.rotation.z = (li % 2 ? 1 : -1) * (li < 2 ? 0.5 : 0.12);
        } else if (falling) {
          // 落下中は手足をばたつかせる（前後で位相をずらす）
          leg.rotation.x = Math.sin(now * 0.021 + li * 1.9 + i) * 0.62
            + (li < 2 ? -0.35 : 0.3);
          leg.rotation.z = (li % 2 ? 1 : -1) * 0.42;
        } else if (!cat.grounded) {
          // 上昇中は前脚をたたみ、後脚を伸ばすペンギンの跳躍姿勢
          const tuck = Math.min(1, Math.max(0, cat.vy / 6));
          leg.rotation.x = (li < 2 ? -0.55 - tuck * 0.4 : 0.5 + tuck * 0.35)
            + Math.sin(now * 0.008 + li * 1.7) * 0.07;
          leg.rotation.z = (li % 2 ? 1 : -1) * 0.08;
        } else if (stunned) {
          leg.rotation.x = Math.sin(now * 0.006 + li * 2.2) * 0.14;
          leg.rotation.z = (li % 2 ? 1 : -1) * 0.3;
        } else {
          leg.rotation.x = Math.sin(legPh) * stride;
          leg.rotation.z = Math.cos(legPh) * 0.05 * u.runBlend;
        }
        // 羽パンチ: 右前脚を溜めてから大きく振り上げる
        if (li === 1 && cat.punchT > 0) {
          leg.rotation.x = punchWind * 0.65 - punchSwing * 2.35;
          leg.rotation.z = -0.38 * punchSwing + 0.12 * punchWind;
        }
      });
      // 尻尾: 根元から先へ位相が遅れて伝わる。状態で張り・垂れが変わる
      u.tailPhase ??= i * 1.37;
      u.tailPhase += animDt * (winnerPose ? 9 : running ? 5.2 : 2.6);
      tailSegs.forEach((seg, si) => {
        const lag = u.tailPhase - si * 0.85;
        seg.rotation.x = (u.tailBaseX ?? -0.55)
          + Math.sin(lag) * (0.1 + si * 0.05)
          + (running ? 0.34 : 0) - (stunned ? 0.55 : 0)
          + (falling ? 0.6 : 0) + (winnerPose ? -0.25 : 0);
        seg.rotation.z = Math.sin(lag * 0.9 + si * 0.7)
          * (winnerPose ? 0.42 : running ? 0.2 : 0.3);
      });
      // 驚き判定: 足元のタイルが抜けそう
      const groundTile = cat.groundTile >= 0 ? game.tiles[cat.groundTile] : null;
      const scared = falling || stunned ||
        (groundTile?.state === "cracking" && groundTile.crackT < (groundTile.crackTotal || 2) * 0.3);
      const hit = (cat.hitFlash ?? 0) > 0;
      if (headG) {
        // 頭は体の上下と逆位相で小さく揺れ、視線は進行・落下に寄る
        const headBob = running ? Math.sin(ph * 2 + 0.7) * 0.045 * u.runBlend : 0;
        headG.rotation.z = stunned
          ? Math.sin(now * 0.007 + i) * 0.3
          : winnerPose ? Math.sin(now * 0.005) * 0.16
          : (running ? Math.sin(ph) * 0.05 * u.runBlend
            : Math.sin(now * 0.0016 + i * 2.1) * 0.055);
        headG.rotation.x = falling ? -0.38
          : stunned ? 0.22 + Math.sin(now * 0.009 + i) * 0.12
          : cat.grounded ? headBob + Math.sin(now * 0.002 + i) * 0.035
          : -0.16 - Math.min(0.2, Math.max(0, cat.vy) * 0.02);
        headG.rotation.y = game.phase === "title"
          ? Math.sin(now * 0.0011 + i * 1.9) * 0.5
          : punchSwing * -0.28 + punchWind * 0.16;
      }
      if (ears) {
        // 耳はバネで遅れて揺れる（目標へ即座に貼り付かない）
        const earTarget = hit ? -0.62 : falling ? -0.55 : stunned ? -0.42
          : running ? 0.3 : scared ? -0.32
          : winnerPose ? -0.12 : Math.sin(now * 0.004 + i * 3) * 0.07;
        u.earVel ??= 0;
        const earAcc = (earTarget - u.earX) * 110 - u.earVel * 12;
        u.earVel += earAcc * Math.min(animDt, 0.05);
        u.earX = Math.max(-0.85, Math.min(0.7, u.earX + u.earVel * Math.min(animDt, 0.05)));
        ears.forEach((ear, ei) => {
          ear.rotation.x = (u.earBaseX ?? 0) + u.earX +
            Math.sin(ph - 0.9 + ei * 0.6) * 0.09 * u.runBlend +
            Math.sin(now * 0.009 + i * 2 + ei * 2.4) * (running ? 0.05 : 0.02);
        });
      }
      if (eyes) {
        // まばたきは滑らかな開閉。被弾でぎゅっと閉じ、スタンで半目、
        // 勝利で笑い目、驚きで見開く
        const blinkCycle = (now * 0.001 + i * 0.37) % 3.6;
        const blinkAmt = blinkCycle < 0.18
          ? Math.sin(blinkCycle / 0.18 * Math.PI) : 0;
        const eyeBX = u.eyeBaseScaleX ?? 0.95;
        const eyeBY = u.eyeBaseScaleY ?? 1.22;
        let sy = 1 - blinkAmt * 0.92, sx = 1;
        if (hit) { sy = 0.1; sx = 1.08; }
        else if (stunned) { sy = 0.42 + Math.sin(now * 0.01 + i) * 0.1; }
        else if (winnerPose) { sy = 0.34; sx = 1.12; }
        else if (scared) { sy = 1.1; sx = 1.08; }
        eyes.forEach((eye) => {
          eye.scale.y = eyeBY * sy;
          eye.scale.x = eyeBX * sx;
        });
        const lidBY = u.lidBaseY ?? 0.055;
        if (lids) lids.forEach((lid) => {
          lid.position.y = sy < 0.5 ? -0.01 : scared ? lidBY + 0.045 : lidBY;
          lid.scale.y = sy < 0.5 ? 1.5 : (u.lidBaseScaleY ?? 0.32);
        });
      }
      if (mouthO) mouthO.visible = scared && !winnerPose && cat.alive;
      if (tongue) tongue.visible = winnerPose;
      // スクワッシュは平滑化し、上昇速度で連続的に伸ばす（体積保存）
      u.squashSm ??= 0;
      u.squashSm += (Math.min(0.3, cat.squash || 0) - u.squashSm)
        * Math.min(1, animDt * 22);
      const sq = u.squashSm;
      const crouch = cat.crouch || 0;
      const stretch = cat.pounced ? 0.27
        : !cat.grounded ? Math.min(0.16, Math.max(-0.05, cat.vy * 0.016)) : 0;
      const breathe = cat.grounded && speed <= 0.5 && !stunned
        ? Math.sin(now * 0.0034 + i * 1.6) * 0.016 : 0;
      // 着地の潰れに上限を付ける（パンケーキ状に潰れない）
      const squashY = Math.max(0.79, 1 - sq - crouch * 0.2 - (stunned ? 0.07 : 0));
      const squashXZ = Math.min(1.16, 1 + sq * 0.5 + crouch * 0.1 + (stunned ? 0.05 : 0));
      const stretchAmt = u.gesture?.kind === "stretch" ? u.gesture.amt : 0;
      bodyG.scale.set(
        baseScale * (u.scaleXZ ?? 1)
          * (squashXZ - stretch * 0.42 + breathe - stretchAmt * 0.03),
        baseScale * (squashY + stretch * 0.3 - stretchAmt * 0.07),
        baseScale * (u.scaleZ ?? 1) * (squashXZ + stretch + stretchAmt * 0.14)
      );
      if (cat.roll > 0) {
        cat.roll = Math.max(0, cat.roll - animDt * 2.2);
        const dir = cat.rollDir ?? 1;
        bodyG.rotation.x = Math.sin(cat.roll * Math.PI) * -(cat.rollAmt ?? 1.9) * dir;
        bodyG.rotation.z = Math.sin(cat.roll * Math.PI) * 0.38 * dir;
        bodyG.rotation.y = 0;
      } else {
        bodyG.rotation.x = cat.grounded
          ? crouch * 0.18 + (running ? 0.07 + Math.sin(ph * 2) * 0.03 * u.runBlend : 0)
            + (stunned ? Math.sin(now * 0.007 + i) * 0.1 : 0)
          : THREE.MathUtils.clamp(-cat.vy * 0.03, -0.42, 0.52);
        bodyG.rotation.z = (running ? Math.sin(ph) * 0.05 * u.runBlend
          : stunned ? Math.sin(now * 0.006 + i) * 0.14 : 0)
          // 方向転換では体を内側へ傾ける（急転換でも滑って見えない）
          + THREE.MathUtils.clamp(-(u.yawVel || 0) * 0.03, -0.16, 0.16)
            * (cat.grounded ? 1 : 0.35) * (0.35 + 0.65 * u.runBlend);
        // パンチの腰のひねり
        bodyG.rotation.y = punchWind * 0.3 - punchSwing * 0.46;
      }
      u.landT = Math.max(0, (u.landT || 0) - animDt);
      bodyG.position.y = baseY
        - (u.landT > 0 ? Math.sin((1 - u.landT / 0.14) * Math.PI) * 0.055 : 0)
        + (running ? (0.5 - Math.cos(ph) * 0.5) * (0.045 + Math.min(speed, 6) * 0.008) * u.runBlend : 0)
        + (winnerPose ? Math.abs(Math.sin(now * 0.0075)) * 0.16 : 0)
        + (game.phase === "title" ? Math.abs(Math.sin(now * 0.0032 + i * 1.15)) * 0.07 : 0);
      // ペンギン固有の動き（よちよち・羽・足・×目）を上書きする
      if (u.isPenguin) animatePenguin(u, {
        now, i, ph, running, falling, stunned, winnerPose,
        punchSwing, punchWind, scared, hit,
        grounded: cat.grounded, pounced: cat.pounced
      });
      // 頭上表示の積み上げは画面上方向で決める。スプライトはカメラ正対で
      // 上端が画面上方向へ伸びるため、ワールドYのまま置くと耳・顔に被る。
      const upY = Math.max(0.55, Math.min(0.95, this.camera.matrixWorld.elements[5]));
      const topScreen = (u.spriteEffH ?? 2.08)
        * Math.max(0.86, Math.min(1.08, squashY + stretch));
      if (marker) {
        // 祝勝中は王冠と顔を見せるため頭上マーカーを消す。脱落後は落下を
        // 見せる短い間だけ残し、観戦へ移ったら穴の上に残さない。
        marker.visible = game.phase !== "done"
          && (cat.alive || performance.now() < (this.specDelayUntil ?? 0));
        marker.position.y = (topScreen + 0.95 + Math.sin(now * 0.006) * 0.09) / upY;
        marker.rotation.y = now * 0.0022;
        const pulse = game.phase === "countdown"
          ? 1.08 + Math.sin(now * 0.012) * 0.2
          : 1.08 + Math.sin(now * 0.006) * 0.04;
        marker.scale.setScalar(pulse);
        if (marker.userData.beam)
          marker.userData.beam.material.opacity = 0.14 + Math.sin(now * 0.008) * 0.05;
        if (marker.userData.glow)
          marker.userData.glow.material.opacity = 0.42 + Math.sin(now * 0.008) * 0.12;
      }
      // 頭上体力バーと被弾の赤発光
      const hpBar = mesh.userData.hpBar;
      if (hpBar) {
        // 祝勝中は体力バー・名前プレートも消して王冠と顔に被せない
        const showBar = cat.alive && game.phase !== "title" && game.phase !== "done";
        hpBar.visible = showBar;
        const plate = mesh.userData.nameplate;
        if (plate) {
          plate.visible = showBar
            && (mesh.userData.plateHuman || game.aliveCount <= 4);
          // 自分は金の逆三角形の上、相手は体力バーの上（どちらも顔に被せない）
          plate.position.y = (topScreen + (i === this.localIndex ? 1.66 : 0.8)
            + (i === this.localIndex ? Math.sin(now * 0.006) * 0.09 : 0)) / upY;
        }
        if (showBar) {
          hpBar.position.y = (topScreen + 0.38) / upY;
          // 親（ペンギンの向き）の回転を打ち消してカメラ正対にする
          const pq = this._tmpQuat ??= new THREE.Quaternion();
          mesh.getWorldQuaternion(pq);
          hpBar.quaternion.copy(pq.invert().multiply(this.camera.quaternion));
          const ratio = Math.max(0, Math.min(1, (cat.hp ?? HP_MAX) / HP_MAX));
          mesh.userData.hpBarFg.scale.x = Math.max(0.001, (mesh.userData.hpBarFgW ?? 0.85) * ratio);
          mesh.userData.hpBarFg.material.color.setHSL(ratio * 0.36, 0.85, 0.52);
          const stunned = (cat.hpStun ?? 0) > 0 || cat.stun > 0;
          // 情報の優先度: 満タンの他のペンギンバーは薄くして散らかりを抑える。
          // 減っている／スタン中／終盤は濃く出すが、床やペンギンの向こう側の
          // バーが透けて顔に重なる混乱を避けるため、深度は自分だけ無効化する
          const important = i === this.localIndex || ratio < 0.999
            || stunned || game.aliveCount <= 4;
          const barAlpha = important ? 1 : 0.3;
          if (mesh.userData.hpBarFrame) {
            mesh.userData.hpBarFrame.material.opacity = 0.97 * barAlpha;
            mesh.userData.hpBarFrame.material.depthTest = i !== this.localIndex;
          }
          mesh.userData.hpBarFg.material.opacity = 0.98 * barAlpha;
          mesh.userData.hpBarFg.material.depthTest = i !== this.localIndex;
          if (mesh.userData.stunStar)
            mesh.userData.stunStar.material.depthTest = false;
          const star = mesh.userData.stunStar;
          star.visible = stunned;
          if (stunned) {
            // 星が頭の周りを回る（近接でもスタンが一目で分かる）
            const a = now * 0.011 + i * 1.7;
            const bw = mesh.userData.hpBarW ?? 0.9;
            star.position.set(Math.cos(a) * bw * 0.8,
              0.04 + Math.sin(a) * 0.18, 0);
            star.scale.setScalar(0.88 + Math.sin(now * 0.02 + i) * 0.09);
            star.material.rotation = now * 0.012;
          }
        }
        const flash = Math.max(0, Math.min(1, (cat.hitFlash ?? 0) / HIT_FLASH_TIME));
        const shell = mesh.userData.flashShell;
        const glow = mesh.userData.flashGlow;
        shell.visible = glow.visible = flash > 0.01 && cat.alive;
        if (shell.visible) {
          shell.material.opacity = Math.min(FEEL.flashMaxOpacity, flash * 0.55);
          const pulse = 1 + (1 - flash) * 0.22;
          shell.scale.set(0.8 * pulse, 1.08 * pulse, 0.8 * pulse);
          glow.material.opacity = Math.min(FEEL.flashMaxOpacity, flash * 0.6);
        }
      }
      // ブロブ影（着地先の投影、統合インスタンスへ書く）
      if (this.blobMesh) {
        let groundY = null;
        for (let layer = 0; layer < LAYERS; layer++) {
          const ly = layerY(layer);
          if (ly <= cat.y + 0.15) { groundY = ly; break; }
        }
        const alphaAttr = this.blobMesh.geometry.getAttribute("aAlpha");
        if (groundY === null || !cat.alive) {
          alphaAttr.setX(i, 0);
          this.dummy.position.set(cat.x, -999, cat.z);
          this.dummy.scale.setScalar(0.0001);
        } else {
          const hgt = Math.max(0, cat.y - groundY);
          const sc = THREE.MathUtils.clamp(1.08 - hgt * 0.035, 0.36, 1.08);
          const breedScale = BREEDS[cat.breed]?.scale ?? 1;
          this.dummy.position.set(
            cat.x - Math.min(0.42, hgt * 0.035), groundY + 0.1,
            cat.z - Math.min(0.24, hgt * 0.02));
          this.dummy.scale.set(sc * 1.12 * breedScale,
            sc * 0.8 * breedScale, 1);
          alphaAttr.setX(i, THREE.MathUtils.clamp(1.0 - hgt * 0.028, 0.25, 1.0));
        }
        this.dummy.rotation.set(-Math.PI / 2, 0, 0);
        this.dummy.updateMatrix();
        this.blobMesh.setMatrixAt(i, this.dummy.matrix);
        if (i === game.cats.length - 1) {
          this.blobMesh.instanceMatrix.needsUpdate = true;
          alphaAttr.needsUpdate = true;
        }
      }
    });
    if (Math.random() < 0.24 && this.fish) {
      this.burst(this.fish.position.x, this.fish.position.y - 0.2, this.fish.position.z,
        1, [0xffffff, 0xcfeaff, 0xffd6e7], 0.3, -0.4, 0.9, 0.8);
    }
    this.dustT -= frameDt;
    if (this.dustT <= 0 && game.phase === "running") {
      this.dustT = 0.09;
      for (const cat of game.cats) {
        if (!cat.alive) continue;
        const sp = Math.hypot(cat.vx, cat.vz);
        if (cat.pounced)
          this.burst(cat.x, cat.y + 0.55, cat.z, 2, [0xffc93c, 0xffffff], 0.5, 0.2, 0.4, -0.5);
        else if (cat.grounded && sp > 4.6 && Math.random() < 0.6)
          this.burst(cat.x, cat.y + 0.08, cat.z, 1, [0xffffff, 0xffd6e7], 0.7, 0.5, 0.45, -1.5);
      }
    }
    const player = game.cats[this.localIndex];
    if (player.alive && player.grounded && player.groundTile >= 0) {
      const gt = game.tiles[player.groundTile];
      if (gt && gt.state === "cracking") {
        const remain = gt.crackT / (gt.crackTotal || 2);
        // 自分の足元が直前段階（残り20%以下）だけ、脈動6Hzに合わせてティック
        if (remain < 0.2 && now - (this.lastTickAt || 0) > 1000 / 6) {
          this.lastTickAt = now;
          this.sfx("tick", { vol: 1, pitch: 1 + (0.2 - remain) * 0.5 });
        }
      }
    }
    // カウントダウンの数字が変わるたびに音（3・2・1同音程）
    if (game.phase === "countdown" && this.started) {
      const n = Math.max(1, Math.ceil(game.countdown));
      if (n !== this.lastCountN) { this.lastCountN = n; this.sfx("count", { vol: 1 }); }
    } else this.lastCountN = 0;
    // 観戦カメラ: 脱落後は見どころを追う。残り2羽は中点を枠に入れて決着を見せ、
    // それ以外は最下層（最も危ない）ペンギンを、頻繁に切り替わらないよう保持して追う
    let focus = player;
    const spectating = !player.alive && game.phase !== "title" && game.phase !== "done";
    if (spectating && performance.now() < (this.specDelayUntil ?? 0)
        && game.aliveCount >= 2) {
      // 脱落直後: 落下する自分を追い、下がり過ぎたら止める
      focus = { x: player.x, y: Math.max(layerY(LAYERS - 1) - 5, player.y),
        z: player.z, vx: player.vx, vz: player.vz, vy: Math.max(-6, player.vy),
        layer: LAYERS - 1, grounded: false };
    } else if (spectating) {
      const aliveCats = this._aliveCats ??= [];
      aliveCats.length = 0;
      for (const c of game.cats) if (c.alive) aliveCats.push(c);
      if (aliveCats.length === 2) {
        const [a, b] = aliveCats;
        focus = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y), z: (a.z + b.z) / 2,
          vx: (a.vx + b.vx) / 2, vz: (a.vz + b.vz) / 2, vy: Math.min(a.vy, b.vy),
          layer: Math.max(a.layer, b.layer), grounded: a.grounded && b.grounded };
        this.specId = null;
      } else if (aliveCats.length > 0) {
        let cur = aliveCats.find((c) => c.id === this.specId);
        let deepest = 0;
        for (const c of aliveCats) if (c.layer > deepest) deepest = c.layer;
        if (!cur || cur.layer < deepest) {
          const cands = aliveCats.filter((c) => c.layer === deepest);
          const cx = cands.reduce((t, c) => t + c.x, 0) / cands.length;
          const cz = cands.reduce((t, c) => t + c.z, 0) / cands.length;
          cur = cands.reduce((best, c) =>
            Math.hypot(c.x - cx, c.z - cz) < Math.hypot(best.x - cx, best.z - cz) ? c : best, cands[0]);
          this.specId = cur.id;
        }
        focus = cur;
      }
    } else this.specId = null;
    const pull = this.aspect >= 1 ? 1 : 1 + (1 - this.aspect) * 0.35;
    if (game.phase === "title" || !this.started) {
      // タイトル: アリーナをゆっくり周回してペンギンたちを見せる
      const a = now * 0.00011;
      const r = 25 * pull;
      const targetPos = this._tmpVec2.set(Math.sin(a) * r, 15 * pull, Math.cos(a) * r);
      const k = 1 - Math.exp(-2.2 * frameDt);
      this.camPos.lerp(targetPos, k);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(0, -3.2, 0);
    } else if (game.phase === "done") {
      // 結果: 優勝ペンギンの周りを回る。顔と王冠が読める近さまで寄り、
      // ペンギンはカメラへ顔を向ける（callポーズ＋笑い目＋尻尾ゆらぎ）
      const winner = game.cats.find((c) => c.placement === 1) ?? focus;
      const a = now * 0.00045;
      const r = 8.0 * pull;
      const targetPos = this._tmpVec2.set(
        winner.x + Math.sin(a) * r, winner.y + 4.4 * pull, winner.z + Math.cos(a) * r);
      const k = 1 - Math.exp(-2.6 * frameDt);
      this.camPos.lerp(targetPos, k);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(winner.x, winner.y + 1.0, winner.z);
    } else {
      const falling = !focus.grounded && focus.vy < -3;
      // ズーム: 残り3羽以下で8%寄り、最下層では5%引いて穴を見せる（滑らかに補間）
      const zoomTarget = spectating
        ? (game.aliveCount <= 2 ? 0.78 : game.aliveCount <= 4 ? 0.86 : 0.90)
        : game.aliveCount <= 2 ? FEEL.camZoomDuel
        : game.aliveCount <= 3 ? FEEL.camZoomLate
        : focus.layer >= LAYERS - 1 ? FEEL.camZoomBottom : 1;
      this.camZoom = (this.camZoom ?? 1) + (zoomTarget - (this.camZoom ?? 1))
        * Math.min(1, frameDt * 1.2);
      // 落下中は少し低く引いて、上層プラットフォームを画面上部へ
      // 押し出しながら下の広い層の着地先まで見せる
      const camH = (falling ? 13.8 : 12.3) * this.camZoom;
      const back = (falling ? 16.2 : 11.3) * this.camZoom;
      // 先読み: 速度×0.35秒を目標に加算（上限1.2タイル相当）。進行方向の床が見える
      let leadX = focus.vx * FEEL.camLeadSec, leadZ = focus.vz * FEEL.camLeadSec;
      const leadLen = Math.hypot(leadX, leadZ), leadMax = FEEL.camLeadMax * 1.77;
      if (leadLen > leadMax) { leadX *= leadMax / leadLen; leadZ *= leadMax / leadLen; }
      const targetPos = this._tmpVec2.set(
        focus.x * 0.55 + leadX * 0.55, focus.y + camH * pull,
        focus.z + back * pull + leadZ * 0.4);
      const dolly = game.phase === "countdown" ? 0.35 : 1;
      // フレームレート非依存の指数スムージング（水平k=4.5/秒、落下時は縦k=9/秒）
      const camDt = Math.min(rawDt, 0.25); // 低fpsでもカメラが落下に置いていかれない
      const followK = spectating && performance.now() >= (this.specDelayUntil ?? 0)
        ? FEEL.camFollowK * 1.8 : FEEL.camFollowK;
      const followXZ = (1 - Math.exp(-followK * camDt)) * dolly;
      const followY = (1 - Math.exp(-(falling ? FEEL.camFallKY : 7) * camDt))
        * (game.phase === "countdown" ? 0.4 : 1);
      this.camPos.x += (targetPos.x - this.camPos.x) * followXZ;
      this.camPos.z += (targetPos.z - this.camPos.z) * followXZ;
      this.camPos.y += (targetPos.y - this.camPos.y) * followY;
      this.camera.position.copy(this.camPos);
      // trauma方式: 揺れ=trauma²、減衰1.4/秒、上限オフセット約0.18タイル。
      // prefers-reduced-motion時は揺らさない
      if (this.shake > 0.001) {
        if (!this.reducedMotion) {
          const trauma = this.shake * this.shake;
          this.camera.position.x += (Math.random() - 0.5) * trauma * 0.64;
          this.camera.position.y += (Math.random() - 0.5) * trauma * 0.64;
          this.camera.position.z += (Math.random() - 0.5) * trauma * 0.32;
          this.camera.rotation.z += (Math.random() - 0.5) * trauma * 0.052; // 回転上限約1.5度
        }
        this.shake = Math.max(0, this.shake - FEEL.traumaDecay * rawDt);
      }
      const lookDrop = Math.max(-3.2, Math.min(0, focus.vy * 0.13));
      // 観戦時は注視点を手前に寄せ、ペンギンが画面下端に沈んで上半分が空にならないようにする
      const lookAhead = spectating ? 1.3 : 2.6;
      this.camera.lookAt(focus.x * 0.8 + leadX * 0.5,
        focus.y - (falling ? 0.95 : 0.4) + lookDrop,
        focus.z - lookAhead + leadZ * 0.4);
    }
    // 腹すべりのFOVキック
    this.fovKick *= Math.exp(-5.5 * frameDt);
    const targetFov = 60 + this.fovKick * 7;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    const focusFalling = !focus.grounded && focus.vy < -3;
    for (let layer = 0; layer < LAYERS; layer++) {
      const above = layerY(layer) > focus.y + 0.5;
      const target = above ? (focusFalling ? 0.018 : 0.04) : 1;
      const cur = this.layerOpacity[layer];
      const next = cur + (target - cur) *
        Math.min(1, Math.min(rawDt, 0.25) * 9);
      this.layerOpacity[layer] = next;
      // 2層以上上はカメラより上にあるので描かない（視界確保＋削減）
      const layerVisible = game.phase === "title" || layer >= focus.layer - 1;
      for (const mesh of [this.tileMeshes[layer], this.tileTopMeshes[layer]]) {
        mesh.visible = layerVisible;
        mesh.material.transparent = next < 0.99;
        mesh.material.opacity = next;
        mesh.material.depthWrite = next > 0.5;
        mesh.renderOrder = next < 0.99 ? 2 : 0;
      }
      this.tileMeshes[layer].castShadow = false;
      if (this.grassMeshes[layer])
        this.grassMeshes[layer].visible = layerVisible && !above;
      const near = layer === focus.layer;
      const wantBase = near ? this.tileGeoNear : this.tileGeoFar;
      const wantTop = near ? this.tileTopGeoNear : this.tileTopGeoFar;
      if (this.tileMeshes[layer].geometry !== wantBase)
        this.tileMeshes[layer].geometry = wantBase;
      if (this.tileTopMeshes[layer].geometry !== wantTop)
        this.tileTopMeshes[layer].geometry = wantTop;
    }
    // 落下先より上にある大きな雲は薄くし、画面上部を塞がない
    for (const plane of this.cloudPlanes) {
      const aboveBy = plane.userData.baseY - focus.y;
      const fade = aboveBy > 18 ? 0.1 : aboveBy > 8 ? 0.28 : 1;
      const cur = plane.material.uniforms.uOpacity.value;
      const target = (plane.userData.baseOpacity ?? 0.97) * fade;
      plane.material.uniforms.uOpacity.value =
        cur + (target - cur) * Math.min(1, frameDt * 4);
    }
    if (this.clouds) {
      for (const sp of this.clouds.children) {
        const aboveBy = (sp.userData.baseY ?? sp.position.y) - focus.y;
        const fade = aboveBy > 20 ? 0.16 : aboveBy > 10 ? 0.38 : 1;
        const target = (sp.userData.baseOpacity ?? sp.material.opacity) * fade;
        sp.material.opacity += (target - sp.material.opacity)
          * Math.min(1, frameDt * 4);
      }
    }
    this.sun.position.set(focus.x + 14, focus.y + 26, focus.z + 8);
    this.sun.target.position.set(focus.x, focus.y, focus.z - 4);
    const dangerTile = player.alive && player.groundTile >= 0
      ? game.tiles[player.groundTile] : null;
    for (let i = 0; i < game.cats.length; i++)
      this._aliveFlags[i] = game.cats[i].alive;
    const hud = this._hudState;
    hud.alive = game.aliveCount;
    hud.aliveFlags = this._aliveFlags;
    hud.myIndex = this.localIndex;
    hud.danger = !!(dangerTile?.state === "cracking" && dangerTile.crackT < (dangerTile.crackTotal || 2) * 0.52);
    hud.punchReady = player.alive && (player.punchCooldown || 0) <= 0;
    hud.hp = player.hp ?? HP_MAX;
    hud.hpStun = player.hpStun ?? 0;
    hud.layersLeft = player.alive ? LAYERS - player.layer : 0;
    hud.layer = player.alive ? player.layer : -1;
    hud.time = game.t;
    hud.countdown = game.phase === "countdown" && this.started ? Math.max(1, Math.ceil(game.countdown)) : 0;
    hud.phase = game.phase;
    this.cb.onHud(hud);
    this.shadowFrame++;
    const shadowEvery = SOFTWARE_GL ? 3
      : game.phase === "title" ? 3
      : (QUALITY.shadowEvery[this.qualityLevel] ?? 1);
    this.renderer.shadowMap.needsUpdate =
      this.shadowFrame <= 3 || this.shadowFrame % shadowEvery === 0;
    this.renderScene(focus, now);
    if (!this._stageReady) { // 初回フレームが描けたらふわっと出す
      this._stageReady = true;
      const st = document.getElementById("stage");
      if (st) requestAnimationFrame(() => st.classList.add("ready"));
    }
  }
}

// ぺんてん！公開版 UI（記録は保存せず、このタブの中だけの通算表示）
// 対戦は4桁の部屋番号でCloudflare部屋サーバー（Durable Objects）につなぐ入力同期:
// サーバーが20Hzで全員の入力フレームを配信し、各端末が同じseed+入力列で
// 決定的sim（60Hz）を回す。切断席はAI引き継ぎ、席トークンで再接続できる。
const $ = (id) => document.getElementById(id);
const stage = $("stage");
const hudEl = $("hud");
const hudAlive = $("hud-alive");
const hudAliveText = $("hud-alive-text");
const hudLayers = $("hud-layers-text");
const layerDots = [...$("layer-dots").children];
const hudTime = $("hud-time");
const restartBtn = $("restart");
const countdownEl = $("countdown");
const messageEl = $("message");
const stickEl = $("stick");
const stickKnob = $("stick-knob");
const touchHint = $("touch-hint");
const coachEl = $("coach");
const jumpWrap = $("jump-wrap");
const jumpBtn = $("jump");
const punchWrap = $("punch-wrap");
const punchBtn = $("punch");
const titleEl = $("title-screen");
const titleStats = $("title-stats");
const resultEl = $("result-screen");
const resultTitle = $("result-title");
const resultBody = $("result-body");
const resultMedal = $("result-medal");
const resultGrid = $("result-grid");
const resultTip = $("result-tip");
const resultStats = $("result-stats");
const againBtn = $("again");
const roomCodeInput = $("room-code");
const playerNameInput = $("player-name");
const roomStatus = $("room-status");
const lobbyEl = $("lobby-screen");
const lobbyCode = $("lobby-code");
const lobbyStatus = $("lobby-status");
const lobbyPlayers = $("lobby-players");
const lobbyStartBtn = $("lobby-start");
const hpWrap = $("hp-wrap");
const hpFill = $("hp-fill");
const hpPct = $("hp-pct");
const hpLabel = $("hp-label");
const hpNote = $("hp-note");
let prevHpShown = HP_MAX;
const aliveStrip = $("alive-strip");
const aliveDots = [];
for (let i = 0; i < CAT_COUNT; i++) {
  const dot = document.createElement("i");
  aliveStrip.appendChild(dot);
  aliveDots.push(dot);
}
const spectateBar = $("spectate-bar");
const spectateText = $("spectate-text");
let spectatePlacement = null;

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ":" + s.toFixed(1).padStart(4, "0");
}

let screen = "title"; // title | lobby | racing | result
let messageTimer = 0;
let hudKey = "";
let selectedBreed = 0; // 既定はコウテイペンギン
const session = { matches: 0, wins: 0, bestTime: null, bestOrder: null };
// ---- サイクル7: 戦績・設定・初回導線の保存（壊れていても止まらない） ----
function loadJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? v : null;
  } catch { return null; }
}
function saveJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch {}
}
const numOr = (v, d) => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : d;
const records = (() => {
  const r = loadJSON("nekoten-records-v1") || {};
  const breedWins = {}, titles = {};
  if (r.breedWins && typeof r.breedWins === "object")
    for (const [k, v] of Object.entries(r.breedWins))
      if (BREEDS[Number(k)] && numOr(v, 0) > 0) breedWins[k] = Math.floor(numOr(v, 0));
  if (r.titles && typeof r.titles === "object")
    for (const [k, v] of Object.entries(r.titles))
      if (k && numOr(v, 0) > 0) titles[String(k).slice(0, 24)] = Math.floor(numOr(v, 0));
  const matches = Math.min(100000, Math.floor(numOr(r.matches, 0)));
  return {
    matches,
    wins: Math.min(matches, Math.floor(numOr(r.wins, 0))),
    bestOrder: r.bestOrder >= 1 && r.bestOrder <= CAT_COUNT ? Math.floor(r.bestOrder) : null,
    bestTime: numOr(r.bestTime, 0) > 0
      ? Math.min(3600, numOr(r.bestTime, 0)) : null,
    breedWins, titles,
    lastBreed: BREEDS[r.lastBreed] ? r.lastBreed : null
  };
})();
if (records.lastBreed !== null) selectedBreed = records.lastBreed;
const saveRecords = () => saveJSON("nekoten-records-v1", records);
const breedWinKinds = () => Object.keys(records.breedWins).length;
const titleKinds = () => Object.keys(records.titles).length;

const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
const settingsState = (() => {
  const st = loadJSON("nekoten-settings-v1") || {};
  let legacyMuted = false;
  try { legacyMuted = localStorage.getItem("nekoten-muted") === "1"; } catch {}
  return {
    volume: typeof st.volume === "number" && Number.isFinite(st.volume)
      ? Math.max(0, Math.min(1, st.volume)) : 1,
    muted: typeof st.muted === "boolean" ? st.muted : legacyMuted,
    vibrate: st.vibrate !== false,
    reduceMotion: typeof st.reduceMotion === "boolean" ? st.reduceMotion : null // null=端末設定に従う
  };
})();
const effectiveReduce = () =>
  settingsState.reduceMotion !== null ? settingsState.reduceMotion : !!reduceQuery?.matches;
function saveSettings() {
  saveJSON("nekoten-settings-v1", settingsState);
  try { localStorage.setItem("nekoten-muted", settingsState.muted ? "1" : "0"); } catch {}
}

const onboard = (() => {
  const o = loadJSON("nekoten-onboard-v1");
  if (o) return { goal: !!o.goal, move: !!o.move, punch: !!o.punch, tile: !!o.tile };
  // 戦績が既にある人は卒業済み扱い（移行時にヒントを蒸し返さない）
  const done = records.matches > 0;
  return { goal: done, move: done, punch: done, tile: done };
})();
const saveOnboard = () => saveJSON("nekoten-onboard-v1", onboard);


// 対戦の状態（Cloudflare部屋サーバー / 入力同期）
const NET_URL = "wss://nekoten-room.xutengjunzai12.workers.dev/room/";
const net = {
  ws: null,
  code: "",
  seat: -1, // 自分の席 0..11
  token: "", // 席トークン（このタブのメモリ内だけ。再接続で席を取り戻す）
  roster: [], // [{seat, breed, name, connected, ai, ready, host}]
  phase: "", // lobby | racing | finished
  ready: false,
  welcomed: false,
  awaitingWelcome: false,
  joinWasToken: false,
  autoCode: false,
  createRetries: 0,
  joinTimer: 0,
  reconnectTimer: 0,
  reconnectDelay: 1000,
  reconnectTries: 0,
  startSentAt: 0, // 開始/再戦の連打ガード
  lastFrameAt: 0, // 入力フレームが止まった検知用
  stallPill: false,
  replayTimer: 0,
  intentionalClose: false,
  // 入力同期
  frames: new Map(), // tick -> frame（適用待ち）
  latestTick: -1,
  nextTick: 0, // 次に適用するtick
  curInputs: {}, // 席 -> [mx, mz, flags]（直近フレームの入力状態）
  aiSeats: new Set(), // bot駆動に切り替わっている席
  delayTicks: 3, // 入力遅延バッファ（3 tick = 150ms）
  finished: false,
  finishSent: false,
  pendingAutoStart: false,
  replaying: false,
  // 入力送信（量子化して変化時だけ）
  lastSentKey: "",
  lastSentAt: 0,
  jumpLatch: false, // 短いタップでもジャンプ入力を落とさないためのラッチ
  punchLatch: false
};
function amHost() {
  // ホスト = 接続中の最小席（試合中はAI引き継ぎ席を除く）。開始・終了申告・再戦の権限だけ。
  if (!net.roster.length || net.seat < 0) return false;
  if (net.phase === "racing") {
    const seats = net.roster.filter((e) => !net.aiSeats.has(e.seat)).map((e) => e.seat);
    return seats.length > 0 && Math.min(...seats) === net.seat;
  }
  const me = net.roster.find((e) => e.seat === net.seat);
  return !!me?.host;
}
function rematchVotes() {
  const humans = net.roster.filter((e) => e.connected);
  return { yes: humans.filter((e) => e.ready).length, total: humans.length };
}
function updateAgainButton() {
  if (!net.token) { againBtn.textContent = "もういちど！"; return; }
  if (net.phase === "finished") {
    const v = rematchVotes();
    againBtn.textContent = amHost()
      ? "同じメンバーでもういちど！（再戦希望 " + v.yes + "/" + v.total + "人）"
      : net.ready ? "再戦に投票済み（押すと取消）"
      : "再戦に投票する";
  } else {
    againBtn.textContent = amHost() ? "同じメンバーでもういちど！" : "ロビーで待つ";
  }
}
// 結果画面に再戦投票の状況を出す（誰が希望しているか顔つきで）
function renderResultNet() {
  const el = $("result-net");
  if (!net.token || net.phase !== "finished" || !net.roster.length) {
    el.style.display = "none";
    el.innerHTML = "";
    return;
  }
  const v = rematchVotes();
  el.style.display = "block";
  el.innerHTML = "";
  const title = document.createElement("p");
  title.className = "rn-title";
  title.textContent = amHost()
    ? "再戦希望 " + v.yes + "/" + v.total + "人。そろったら上のボタンで再戦！"
    : "再戦希望 " + v.yes + "/" + v.total + "人。ホストが始めると再戦が始まります";
  const chips = document.createElement("div");
  chips.className = "rn-chips";
  for (const e of [...net.roster].sort((a, b) => a.seat - b.seat)) {
    const chip = document.createElement("span");
    chip.className = "vote-chip" + (e.ready && e.connected ? " yes" : "")
      + (e.connected ? "" : " off");
    const face = document.createElement("span");
    face.className = "vc-face";
    face.innerHTML = breedFaceSVG(e.breed);
    const label = document.createElement("span");
    label.textContent = ((e.name || "").trim() || "P" + (e.seat + 1))
      + (e.seat === net.seat ? "（あなた）" : "")
      + (!e.connected ? "・切断中" : e.ready ? "・再戦希望" : "・考え中");
    chip.append(face, label);
    chips.appendChild(chip);
  }
  el.append(title, chips);
  updateAgainButton();
}
// 接続状態ピル（接続中／切断・再接続中を常時表示）
function setConnPill(text, warn) {
  const pill = $("conn-pill");
  if (!text) { pill.style.display = "none"; return; }
  $("conn-text").textContent = text;
  pill.classList.toggle("warn", !!warn);
  pill.style.display = "flex";
}
// リロード時の席復帰: 席トークンをこのタブ内（sessionStorage）にだけ保持する
const SEAT_KEY = "nekoten-seat";
function saveSeat() {
  try {
    if (net.code && net.token)
      sessionStorage.setItem(SEAT_KEY, JSON.stringify({
        code: net.code, token: net.token, seat: net.seat, at: Date.now(),
        name: cleanPlayerName(playerNameInput.value), breed: selectedBreed
      }));
  } catch {}
}
function clearSavedSeat() {
  try { sessionStorage.removeItem(SEAT_KEY); } catch {}
}
function loadSavedSeat() {
  try {
    const raw = sessionStorage.getItem(SEAT_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!/^\d{4}$/.test(saved.code || "") || !saved.token ||
        Date.now() - (saved.at || 0) > 30 * 60 * 1000) {
      clearSavedSeat();
      return null;
    }
    return saved;
  } catch { return null; }
}
function setRoomQuery(code) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (code) params.set("room", code);
    else params.delete("room");
    const q = params.toString();
    window.history.replaceState(null, "",
      window.location.pathname + (q ? "?" + q : ""));
  } catch {}
}

function showMessage(text, sec, kind) {
  window.clearTimeout(messageTimer);
  messageEl.textContent = text;
  messageEl.classList.toggle("milestone", kind === "milestone");
  messageEl.classList.toggle("ko", kind === "ko");
  messageEl.style.display = text ? "block" : "none";
  if (text) {
    messageEl.classList.remove("pop");
    void messageEl.offsetWidth;
    messageEl.classList.add("pop");
  }
  if (text && sec > 0) {
    messageTimer = window.setTimeout(() => {
      messageEl.textContent = "";
      messageEl.style.display = "none";
    }, sec * 1000);
  }
}

// 試合の見どころフィード: 脱落・スタン確定を右側に小さく流す。
// 最大3件、約3.4秒で消える。ペンギンの顔も操作ボタンも隠さない位置。
const feedEl = $("event-feed");
function pushFeed(f) {
  if (!feedEl || screen !== "racing" || !f?.text) return;
  const chip = document.createElement("div");
  chip.className = "feed-chip " + (f.kind || "out");
  const dot = document.createElement("span");
  dot.className = "feed-dot";
  dot.style.background = BREEDS[f.breed ?? 0]?.dot || "#ffb6d2";
  const label = document.createElement("span");
  label.textContent = f.text;
  chip.append(dot, label);
  feedEl.appendChild(chip);
  while (feedEl.children.length > 3) feedEl.firstChild.remove();
  window.setTimeout(() => {
    chip.classList.add("out");
    window.setTimeout(() => chip.remove(), 320);
  }, 4200);
}
function clearFeed() { if (feedEl) feedEl.innerHTML = ""; }

function statsText() {
  if (records.matches === 0) return "";
  let t = "通算" + records.matches + "試合 ／ 優勝" + records.wins + "回";
  if (records.bestOrder !== null) t += " ／ 最高" + records.bestOrder + "位";
  t += " ／ 優勝した種類 " + breedWinKinds() + "/" + BREEDS.length;
  if (titleKinds() > 0) t += " ／ 称号" + titleKinds() + "種";
  return t;
}
function refreshStats() {
  titleStats.textContent = statsText();
  resultStats.textContent = statsText();
  $("start").classList.toggle("first-pulse", records.matches === 0);
}

// 初回導線: 目標（カウントダウン）→ドラッグ移動→羽パンチ→床が落ちる、の順に
// 1つずつ出す。覚えたものは保存して二度と出さない（2回目以降は邪魔しない）。
let touchHintTimer = 0;
let coachStep = null, coachTimer = 0, coachQueueTile = false;
let prevCountdown = 0, prevLayer = 0;
function showCoach(step, text, sec, pos) {
  coachStep = step;
  coachEl.textContent = text;
  coachEl.className = "show " + (pos || "tip");
  window.clearTimeout(coachTimer);
  if (sec > 0) coachTimer = window.setTimeout(() => {
    // 時間切れでも卒業扱いにして、次試合で蒸し返さない
    if (step === "punch" && !onboard.punch) { onboard.punch = true; saveOnboard(); }
    if (step === "tile" && !onboard.tile) { onboard.tile = true; saveOnboard(); }
    hideCoach(step);
    if (step === "punch" && coachQueueTile) { coachQueueTile = false; maybeCoachTile(); }
  }, sec * 1000);
}
function hideCoach(step) {
  if (step && coachStep !== step) return;
  window.clearTimeout(coachTimer);
  coachStep = null;
  coachEl.className = "";
  coachEl.textContent = "";
  punchBtn.classList.remove("coach-pulse");
}
function maybeCoachPunch() {
  if (onboard.punch || screen !== "racing" || coachStep) return;
  showCoach("punch", "羽パンチで近くのペンギンを飛ばそう！", 9, "tip");
  punchBtn.classList.add("coach-pulse");
}
function maybeCoachTile() {
  if (onboard.tile || screen !== "racing") return;
  if (coachStep || !onboard.move) { coachQueueTile = true; return; }
  showCoach("tile", "ひび割れた床は落ちるよ！逃げよう", 6, "tip");
}
function learnPunch() {
  if (onboard.punch) return;
  onboard.punch = true; saveOnboard();
  hideCoach("punch");
  if (coachQueueTile) {
    coachQueueTile = false;
    window.setTimeout(maybeCoachTile, 600);
  }
}
function hideTouchHint(learned) {
  window.clearTimeout(touchHintTimer);
  touchHint.classList.remove("show");
  if (learned && !onboard.move) {
    onboard.move = true; saveOnboard();
    window.setTimeout(maybeCoachPunch, 700);
  }
}
function maybeShowTouchHint() {
  if (onboard.move) return;
  const label = touchHint.querySelector("p");
  if (label) label.textContent =
    window.matchMedia?.("(pointer: fine)").matches && !("ontouchstart" in window)
      ? "WASD / 矢印キーで移動" : "左側をドラッグで移動";
  touchHint.classList.add("show");
  window.clearTimeout(touchHintTimer);
  // 覚えていないうちは次試合でも出す。試合中ずっと居座らないよう12秒で引く
  touchHintTimer = window.setTimeout(() => hideTouchHint(false), 12000);
}

function setScreen(next) {
  screen = next;
  const inGame = next === "racing"; // 結果画面はカードだけを見せる
  hudEl.style.display = inGame ? "flex" : "none";
  restartBtn.style.display = inGame && !net.token ? "flex" : "none"; // 対戦中は再スタート不可
  jumpWrap.style.display = next === "racing" ? "block" : "none";
  punchWrap.style.display = next === "racing" ? "block" : "none";
  titleEl.style.display = next === "title" ? "flex" : "none";
  lobbyEl.style.display = next === "lobby" ? "flex" : "none";
  resultEl.style.display = next === "result" ? "flex" : "none";
  for (const [el, name] of [[titleEl, "title"], [lobbyEl, "lobby"], [resultEl, "result"]]) {
    el.classList.remove("enter");
    if (next === name) {
      void el.offsetWidth;
      el.classList.add("enter");
    }
  }
  if (next !== "racing") countdownEl.style.display = "none";
  if (next !== "racing") stickEl.style.display = "none"; // スティックは対戦中・タップ中だけ
  updateAgainButton();
  aliveStrip.style.display = inGame ? "flex" : "none";
  hpWrap.style.display = inGame ? "block" : "none";
  if (next !== "racing") spectateBar.style.display = "none";
  if (next === "racing") {
    clearFeed(); // 前試合の見どころを残さない
    spectateBar.style.display = "none"; // 前試合の観戦バーを残さない
    spectatePlacement = null;
    prevCountdown = 0; prevLayer = 0; coachQueueTile = false;
    if (!onboard.goal)
      showCoach("goal", "最後の1羽まで生き残ろう！", 0, "goal");
    maybeShowTouchHint();
  } else {
    clearFeed();
    hideTouchHint(false);
    hideCoach();
  }
  $("mute").classList.toggle("in-game", next === "racing");
  $("settings-btn").classList.toggle("in-game", next === "racing");
  const slot = next === "lobby" ? $("preview-slot-lobby")
    : next === "title" ? $("preview-slot-title") : null;
  if (slot && typeof previewEl !== "undefined" && previewEl.parentElement !== slot) {
    slot.appendChild(previewEl);
  }
}

const game = new CatSurvivalGame(stage, {
  onHud: (h) => {
    const key = h.alive + "|" + h.layersLeft + "|" + h.layer + "|" + h.countdown + "|" + h.phase +
      "|" + (h.danger ? 1 : 0) + "|" + (h.punchReady ? 1 : 0) + "|" + Math.floor(h.time * 10) +
      "|" + Math.round((h.hp ?? HP_MAX) * 2) + "|" + Math.ceil((h.hpStun ?? 0) * 10);
    if (key === hudKey) return;
    const prevAlive = hudKey ? Number(hudKey.split("|")[0]) : h.alive;
    hudKey = key;
    const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    setText(hudAliveText, "残り" + h.alive + "羽");
    if (h.alive < prevAlive && screen === "racing") {
      hudAlive.classList.remove("bump");
      void hudAlive.offsetWidth;
      hudAlive.classList.add("bump");
    }
    setText(hudLayers, h.layersLeft > 0 ? "残り" + h.layersLeft + "層" : "観戦中");
    if (spectateBar.style.display === "flex" && spectatePlacement)
      setText(spectateText, spectatePlacement + "位　残り" + h.alive + "羽");
    layerDots.forEach((dot, i) => {
      const cls = h.layer < 0 ? "" : i < h.layer ? "" : i === h.layer ? "current" : "on";
      if (dot.className !== cls) dot.className = cls;
    });
    setText(hudTime, fmtTime(h.time));
    if (h.aliveFlags) aliveDots.forEach((dot, i) => {
      const cls = !h.aliveFlags[i] ? "out" : i === h.myIndex ? "me" : "";
      if (dot.className !== cls) dot.className = cls;
    });
    hudLayers.parentElement.classList.toggle("danger", !!h.danger);
    punchBtn.classList.toggle("cooling", !h.punchReady);
    // 自分の体力ゲージ
    const hp = Math.max(0, Math.min(HP_MAX, h.hp ?? HP_MAX));
    // 幅ではなくtransformで動かし、レイアウト再計算を避ける
    hpFill.style.transform = "scaleX(" + (hp / HP_MAX) + ")";
    setText(hpPct, Math.round(hp) + "%");
    hpWrap.classList.toggle("low", hp <= 66 && hp > PUNCH_DAMAGE);
    hpWrap.classList.toggle("critical", hp <= PUNCH_DAMAGE && !(h.hpStun > 0));
    hpWrap.classList.toggle("stunned", h.hpStun > 0);
    setText(hpLabel, h.hpStun > 0 ? "スタン中！" : "体力");
    const hpNoteText = h.hpStun > 0
      ? "あと" + h.hpStun.toFixed(1) + "秒動けない" + (h.alive <= 4 ? "" : "（回復中）")
      : hp <= PUNCH_DAMAGE ? "あと羽パンチ1発でスタン！"
      : h.alive <= 4 ? "残り4羽以下・体力は回復しない"
      : "羽パンチ3発でスタン・2分で全快";
    setText(hpNote, hpNoteText);
    if (hp < prevHpShown - 1 && screen === "racing") {
      hpWrap.classList.remove("hit");
      void hpWrap.offsetWidth;
      hpWrap.classList.add("hit");
    }
    prevHpShown = hp;
    if (screen === "racing") {
      if (prevCountdown > 0 && h.countdown === 0) {
        if (!onboard.goal) { onboard.goal = true; saveOnboard(); hideCoach("goal"); }
        if (onboard.move) window.setTimeout(maybeCoachPunch, 900);
      }
      if (h.countdown === 0 && h.phase === "running" && h.danger) maybeCoachTile();
      if (h.layer > prevLayer && h.layer > 0) maybeCoachTile();
      prevCountdown = h.countdown;
      if (h.layer >= 0) prevLayer = h.layer;
    }
    if (h.countdown > 0 && screen === "racing") {
      if (countdownEl.textContent !== String(h.countdown)) {
        countdownEl.textContent = String(h.countdown);
        countdownEl.classList.remove("pop");
        void countdownEl.offsetWidth;
        countdownEl.classList.add("pop");
      }
      countdownEl.style.display = "block";
    } else {
      countdownEl.style.display = "none";
      countdownEl.textContent = "";
    }
  },
  onMessage: showMessage,
  onFeed: (f) => pushFeed(f),
  onSpectate: (placement) => {
    spectatePlacement = placement;
    hideTouchHint(false);
    hideCoach();
    jumpWrap.style.display = "none";
    punchWrap.style.display = "none";
    hpWrap.style.display = "none";
    spectateText.textContent = placement + "位・観戦中";
    restartBtn.style.display = "none"; // 観戦バー側の「もういちど」と重複させない
    // 対戦中は試合を止められないので再戦ボタンは出さない
    $("spectate-again").style.display = net.token ? "none" : "block";
    $("spectate-again").textContent = "もういちど";
    spectateBar.style.display = "flex";
  },
  onResult: (r) => {
    session.matches++;
    if (r.won) session.wins++;
    // 戦績を保存（品種別優勝・称号コレクション含む）
    const localBreed = r.ranking?.find((e) => e.isLocal)?.breed ?? selectedBreed;
    const prevBest = records.bestOrder;
    const isNewTitle = !!(r.title && !records.titles[r.title]);
    const isFirstBreedWin = !!(r.won && !records.breedWins[localBreed]);
    records.matches++;
    if (r.won) {
      records.wins++;
      records.breedWins[localBreed] = (records.breedWins[localBreed] || 0) + 1;
    }
    if (records.bestTime === null || r.survivalTime > records.bestTime)
      records.bestTime = r.survivalTime;
    if (records.bestOrder === null || r.order < records.bestOrder)
      records.bestOrder = r.order;
    if (r.title) records.titles[r.title] = (records.titles[r.title] || 0) + 1;
    saveRecords();
    r._isNewTitle = isNewTitle;
    r._isFirstBreedWin = isFirstBreedWin;
    r._localBreed = localBreed;
    r._prevBest = prevBest;
    resultMedal.textContent = r.won ? "冠" : String(r.order);
    resultTitle.textContent = r.won ? "優勝！" : r.order + "位";
    resultBody.textContent = r.won
      ? "最後まで生き残った！黄金の小魚はあなたのもの"
      : r.order <= 3 ? "あと少しで優勝だった…！"
      : r.order <= 6 ? "床が抜けて脱落…でも健闘した！"
      : "床が抜けて脱落…";
    resultGrid.innerHTML =
      '<div class="result-cell"><span class="rc-label">生存タイム</span>' +
      '<span class="rc-value" data-count="' + r.survivalTime + '" data-fmt="time">0:00.0</span></div>' +
      '<div class="result-cell"><span class="rc-label">落とした数</span>' +
      '<span class="rc-value" data-count="' + (r.koCount || 0) + '" data-suffix="羽">0羽</span></div>' +
      '<div class="result-cell"><span class="rc-label">パンチ命中</span>' +
      '<span class="rc-value" data-count="' + (r.punchHits || 0) + '" data-suffix="発">0発</span></div>' +
      '<div class="result-cell"><span class="rc-label">スタンさせた</span>' +
      '<span class="rc-value" data-count="' + (r.stunInflicted || 0) + '" data-suffix="回">0回</span></div>' +
      '<div class="result-cell"><span class="rc-label">落ちた層</span>' +
      '<span class="rc-value" data-count="' + r.drops + '" data-suffix="層">0層</span></div>' +
      '<div class="result-cell"><span class="rc-label">受けたパンチ</span>' +
      '<span class="rc-value" data-count="' + (r.punchTaken || 0) + '" data-suffix="発">0発</span></div>';
    // ハイライト: 実際に数えた出来事だけをチップで見せる
    const hlEl = $("result-highlights");
    hlEl.innerHTML = "";
    const hlChips = [];
    (r.koNames || []).slice(0, 3).forEach((n) => hlChips.push([n + "を落とした", ""]));
    if ((r.koNames || []).length > 3)
      hlChips.push(["ほか" + (r.koNames.length - 3) + "羽を落とした", ""]);
    if ((r.punchThrown || 0) >= 3)
      hlChips.push(["パンチ命中率 " +
        Math.min(100, Math.round((r.punchHits || 0) / r.punchThrown * 100)) + "%（" +
        (r.punchHits || 0) + "/" + r.punchThrown + "発）", "plain"]);
    if ((r.maxLayer || 0) >= LAYERS - 1)
      hlChips.push(["最終層まで到達", "plain"]);
    for (const [text, cls] of hlChips) {
      const chip = document.createElement("span");
      chip.className = "hl-chip" + (cls ? " " + cls : "");
      chip.textContent = text;
      hlEl.appendChild(chip);
    }
    hlEl.style.display = hlChips.length ? "flex" : "none";
    // 統計カウントアップ（タップスキップで即最終値）
    resultEl.classList.remove("skip");
    const countEls = [...resultGrid.querySelectorAll("[data-count]")];
    const t0 = performance.now();
    const tickCount = () => {
      const k = resultEl.classList.contains("skip") ? 1
        : Math.min(1, (performance.now() - t0) / 900);
      for (const el of countEls) {
        const v = Number(el.dataset.count) * k;
        el.textContent = el.dataset.fmt === "time" ? fmtTime(v)
          : Math.round(v) + (el.dataset.suffix || "");
      }
      if (k < 1 && screen === "result") requestAnimationFrame(tickCount);
    };
    requestAnimationFrame(tickCount);
    const titleEl2 = $("result-title-tag");
    if (titleEl2) titleEl2.textContent = r.title ? "称号「" + r.title + "」" : "";
    const podiumEl = $("result-podium");
    podiumEl.innerHTML = "";
    podiumEl.style.display = r.ranking?.[0]?.placement === 1 ? "" : "none";
    if (r.ranking?.length >= 3 && r.ranking[0].placement === 1) {
      for (const entry of [r.ranking[1], r.ranking[0], r.ranking[2]]) {
        const pod = document.createElement("div");
        pod.className = "pod p" + entry.placement + (entry.isLocal ? " me" : "");
        const dot = document.createElement("span");
        dot.className = "pod-face";
        dot.innerHTML = breedFaceSVG(entry.breed);
        const nm = document.createElement("span");
        nm.className = "pod-name";
        nm.textContent = entry.name;
        const bd = document.createElement("span");
        bd.className = "pod-breed";
        bd.textContent = BREEDS[entry.breed].name;
        const rk = document.createElement("span");
        rk.className = "pod-rank";
        rk.textContent = entry.placement + "位";
        pod.append(dot, nm, bd, rk);
        podiumEl.appendChild(pod);
      }
    }
    const rankingEl = $("result-ranking");
    rankingEl.innerHTML = "";
    (r.ranking ?? []).forEach((entry, ri) => {
      const li = document.createElement("li");
      li.style.animationDelay = (0.5 + ri * 0.03) + "s";
      if (entry.isLocal) li.className = "me";
      const rk = document.createElement("span");
      rk.className = "rk";
      rk.textContent = entry.placement ? entry.placement + "位" : "—";
      const fc = document.createElement("span");
      fc.className = "rank-face";
      fc.innerHTML = breedFaceSVG(entry.breed);
      const nm = document.createElement("span");
      nm.textContent = entry.name + "（" + BREEDS[entry.breed].name + "）";
      const tt = document.createElement("span");
      tt.className = "title-tag";
      tt.textContent = entry.title;
      li.append(rk, fc, nm, tt);
      rankingEl.appendChild(li);
    });
    resultTip.textContent =
      r._isFirstBreedWin && breedWinKinds() < BREEDS.length
        ? BREEDS[r._localBreed].name + "で初優勝！優勝した種類は" + breedWinKinds() +
          "/" + BREEDS.length + "。次は別のペンギンでも狙ってみよう"
      : r._isNewTitle
        ? "新しい称号「" + r.title + "」を集めた！（" + titleKinds() + "種）"
      : r._prevBest !== null && r.order < r._prevBest
        ? "自己最高の" + r.order + "位！この調子でもう1試合"
      : r.won
        ? "完璧な立ち回り！次は友達と部屋番号で対戦してみよう"
        : "コツ: 床を温存してゆっくり歩く。腹すべりで相手を落とすのも手";
    refreshStats();
    refreshBreedPickers();
    setScreen("result");
  },
});

{
  // 回転・キーボード開閉でresizeが連打されても、rAFで1回にまとめてから
  // canvasとカメラへ反映する（再確保の繰り返しによるカクつき防止）
  let resizeQueued = false;
  const queueResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      game.resize(stage.clientWidth, stage.clientHeight);
    });
  };
  new ResizeObserver(queueResize).observe(stage);
  window.addEventListener("orientationchange", () => {
    window.setTimeout(queueResize, 60);
    window.setTimeout(queueResize, 300);
  });
  // iPhone Safari: キーボード表示でvisualViewportが縮んだらルート高さを追従させ、
  // 入力欄と確定ボタンがキーボードの裏に隠れないようにする
  const rootEl = document.getElementById("root");
  const syncViewport = () => {
    const vv = window.visualViewport;
    if (!vv || !rootEl) return;
    const h = Math.round(vv.height);
    // 高さが変わっていないのに書き込むとresize/scrollが連鎖して
    // メインスレッドを塞ぐため、変化した時だけ反映する
    if (Math.abs((syncViewport._h ?? -1) - h) < 2) return;
    syncViewport._h = h;
    rootEl.style.height = h + "px";
    queueResize();
    // キーボードで表示領域が縮んだら、入力中のカードを可視範囲へ寄せ直す
    const ae = document.activeElement;
    if (ae && (ae.id === "player-name" || ae.id === "room-code")) {
      window.clearTimeout(syncViewport._t);
      syncViewport._t = window.setTimeout(() =>
        ae.closest(".room-card")?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    }
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewport);
  }
  // 回転直後はvisualViewportの値が遅れて確定することがあるため追い同期する
  window.addEventListener("resize", () => {
    syncViewport();
    window.setTimeout(syncViewport, 120);
    window.setTimeout(syncViewport, 400);
  });
  const scrollFieldIntoView = (el) => {
    window.setTimeout(() => {
      el.closest(".room-card")?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 320);
  };
  for (const id of ["player-name", "room-code"]) {
    const el = $(id);
    el?.addEventListener("focus", () => scrollFieldIntoView(el));
  }
  // タッチ端末では部屋番号は専用キーパッドで入れる。ネイティブキーボードを
  // 出さないことで、入力欄とボタンが隠れる問題自体を避ける
  if (window.matchMedia?.("(pointer: coarse)").matches) {
    const code = $("room-code");
    if (code) code.setAttribute("inputmode", "none");
  }
}

// ---- ペンギンの種類セレクター ----
const BREED_TAGS = [
  "オレンジの頬", "赤いマフラー", "青いキャップ", "顎ひも", "黄色い冠羽",
  "胸の帯・二本", "ピンクの目元", "お腹の斑点", "ピンクのリボン", "黄色い頭", "ミントのニット帽"
];
const breedPickers = [];

// ペンギン種チップの顔アイコン: 色・模様・くちばし・飾りで11種を見分けるSVG
// （試合・プレビューと同じ3D描画へ後から差し替える。それまでの表示）
const hexCss = (n) => "#" + (n ?? 0xffffff).toString(16).padStart(6, "0");
function breedFaceSVG(i) {
  const b = BREEDS[i] ?? BREEDS[0];
  const body = hexCss(b.body), belly = hexCss(b.belly), beak = hexCss(b.beak);
  const clipId = "bfc" + i;
  let extra = "";
  if (b.face)
    extra += `<ellipse cx="32" cy="27" rx="15.5" ry="14.5" fill="${hexCss(b.face)}"/>`;
  if (b.headBand)
    extra += `<path d="M17 22 Q32 8 47 22 Q32 15 17 22 Z" fill="#ffffff"/>`;
  if (b.cheek)
    extra += `<ellipse cx="17.5" cy="30" rx="5" ry="8.5" fill="${hexCss(b.cheek)}" transform="rotate(14 17.5 30)"/>`
      + `<ellipse cx="46.5" cy="30" rx="5" ry="8.5" fill="${hexCss(b.cheek)}" transform="rotate(-14 46.5 30)"/>`;
  if (b.chinStrap)
    extra += `<path d="M18.5 24 Q32 44 45.5 24" fill="none" stroke="${body}" stroke-width="2.4"/>`;
  if (b.band)
    for (let k = 0; k < b.band; k++)
      extra += `<path d="M15 ${44 + k * 6} Q32 ${51 + k * 6} 49 ${44 + k * 6}" fill="none" stroke="${body}" stroke-width="3.2"/>`;
  if (b.spots)
    extra += `<circle cx="26" cy="50" r="1.8" fill="${body}"/><circle cx="37" cy="55" r="1.8" fill="${body}"/><circle cx="31" cy="44" r="1.5" fill="${body}"/>`;
  if (b.crest)
    extra += `<path d="M20 17 L9 10 M21 20 L8 16 M44 17 L55 10 M43 20 L56 16" stroke="#ffc93c" stroke-width="2.6" stroke-linecap="round"/>`;
  const eye = (cx) =>
    (b.eyeRing ? `<circle cx="${cx}" cy="26" r="5" fill="${hexCss(b.eyeRing)}"/>` : "")
    + `<circle cx="${cx}" cy="26" r="3.1" fill="${hexCss(b.eye ?? 0x1c2129)}"/>`
    + `<circle cx="${cx + 1.1}" cy="24.9" r="1" fill="#ffffff"/>`;
  let acc = "";
  if (b.accessory === "scarf")
    acc = `<path d="M15 40 Q32 48 49 40 L49 46 Q32 54 15 46 Z" fill="${hexCss(b.accColor)}"/>`
      + `<rect x="39" y="44" width="7" height="13" rx="3" fill="${hexCss(b.accColor)}"/>`;
  else if (b.accessory === "cap")
    acc = `<path d="M16 17 Q32 2 48 17 Z" fill="${hexCss(b.accColor)}"/>`
      + `<ellipse cx="32" cy="18" rx="13" ry="3.4" fill="${hexCss(b.accColor)}"/>`;
  else if (b.accessory === "knit")
    acc = `<path d="M15 18 Q32 1 49 18 Z" fill="${hexCss(b.accColor)}"/>`
      + `<rect x="14" y="16" width="36" height="6" rx="3" fill="#ffffff"/>`
      + `<circle cx="32" cy="5" r="4.4" fill="#ffffff"/>`;
  else if (b.accessory === "bow")
    acc = `<path d="M44 12 L34 6 L35 17 Z M44 12 L54 6 L53 17 Z" fill="${hexCss(b.accColor)}"/>`
      + `<circle cx="44" cy="12" r="3" fill="#ffffff"/>`;
  return '<svg viewBox="10 1 44 44" aria-hidden="true" focusable="false">'
    + `<defs><clipPath id="${clipId}"><ellipse cx="32" cy="35" rx="21" ry="27"/></clipPath></defs>`
    + `<ellipse cx="32" cy="35" rx="21" ry="27" fill="${body}"/>`
    + `<g clip-path="url(#${clipId})">`
    + `<ellipse cx="32" cy="45" rx="14.5" ry="19" fill="${belly}"/>`
    + extra
    + "</g>"
    + eye(24.5) + eye(39.5)
    + `<path d="M27.5 31.5 Q32 29.8 36.5 31.5 L32 38.5 Z" fill="${beak}"/>`
    + `<ellipse cx="20.5" cy="33" rx="3.4" ry="2.2" fill="#ffb3a7" opacity="0.85"/>`
    + `<ellipse cx="43.5" cy="33" rx="3.4" ry="2.2" fill="#ffb3a7" opacity="0.85"/>`
    + acc
    + "</svg>";
}
function randomFaceSVG() {
  return '<svg viewBox="10 1 44 44" aria-hidden="true" focusable="false">'
    + '<ellipse cx="32" cy="35" rx="21" ry="27" fill="#fff7e0" stroke="#a86a00" stroke-width="2.4"/>'
    + '<ellipse cx="32" cy="45" rx="14.5" ry="19" fill="#ffffff"/>'
    + '<text x="32" y="34" text-anchor="middle" font-size="24" font-weight="800" fill="#e08a00" font-family="inherit">?</text>'
    + '<path d="M27.5 40 Q32 38.4 36.5 40 L32 46.5 Z" fill="#f59a23"/>'
    + '</svg>';
}

function buildBreedPicker(el) {
  const chips = BREEDS.map((breed, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "breed-chip";
    btn.setAttribute("aria-label", breed.name + "（" + breed.desc + "）");
    const dot = document.createElement("span");
    dot.className = "breed-face";
    dot.innerHTML = breedFaceSVG(i);
    btn.style.setProperty("--chip-tint", "#eef4f8");
    const label = document.createElement("span");
    label.className = "breed-name";
    label.textContent = breed.name;
    if (breed.name.length >= 7) btn.classList.add("long");
    if (breed.name.length >= 10) {
      btn.classList.add("xlong");
      label.innerHTML = breed.name.replace("ペンギン", "<wbr>ペンギン");
    }
    const badge = document.createElement("span");
    badge.className = "breed-win-badge";
    badge.textContent = "冠";
    badge.setAttribute("aria-hidden", "true");
    btn.append(badge, dot, label);
    btn.addEventListener("click", () => selectBreed(i));
    el.appendChild(btn);
    return btn;
  });
  const randomBtn = document.createElement("button");
  randomBtn.type = "button";
  randomBtn.className = "breed-chip random";
  randomBtn.setAttribute("aria-label", "おまかせ（ランダムに選ぶ）");
  const randomDot = document.createElement("span");
  randomDot.className = "breed-face";
  randomDot.innerHTML = randomFaceSVG();
  const randomLabel = document.createElement("span");
  randomLabel.className = "breed-name";
  randomLabel.textContent = "おまかせ";
  randomBtn.append(randomDot, randomLabel);
  randomBtn.addEventListener("click", () => {
    let next = selectedBreed;
    while (next === selectedBreed)
      next = Math.floor(Math.random() * BREEDS.length);
    selectBreed(next);
  });
  el.appendChild(randomBtn);
  breedPickers.push({ chips });
}
function refreshBreedPickers() {
  const breed = BREEDS[selectedBreed];
  for (const { chips } of breedPickers) {
    chips.forEach((chip, i) => {
      chip.classList.toggle("selected", i === selectedBreed);
      chip.setAttribute("aria-pressed", String(i === selectedBreed));
      const w = records.breedWins[i] || 0;
      chip.classList.toggle("has-win", w > 0);
      if (w > 0) chip.title = BREEDS[i].name + "で優勝" + w + "回";
      else chip.removeAttribute("title");
    });
  }
  previewName.textContent = breed.name;
  previewName.classList.toggle("long", breed.name.length >= 10);
  if (breed.name.length >= 10)
    previewName.innerHTML = breed.name.replace("ペンギン", "<wbr>ペンギン");
  previewDesc.textContent = breed.desc;
  const selWins = records.breedWins[selectedBreed] || 0;
  previewTag.textContent = BREED_TAGS[selectedBreed] + "　" + (selectedBreed + 1) +
    " / " + BREEDS.length +
    (selWins > 0 ? "・優勝" + selWins + "回" : records.matches > 0 ? "・未優勝" : "");
  setPreviewBreed(selectedBreed);
}
function selectBreed(i) {
  const changed = i !== selectedBreed;
  selectedBreed = i;
  if (records.lastBreed !== i) { records.lastBreed = i; saveRecords(); }
  refreshBreedPickers();
  if (changed) {
    previewEl.classList.remove("swap");
    void previewEl.offsetWidth;
    previewEl.classList.add("swap");
    previewHop = 1;
    game.beep(740 + i * 30, 0.09, "triangle", 0.06);
  }
  if (screen === "title" || screen === "lobby") game.setLocalBreed(i);
  if (net.token && (net.phase === "lobby" || net.phase === "finished")) {
    sendNet({ t: "breed", breed: i });
    const me = net.roster.find((e) => e.seat === net.seat);
    if (me) {
      me.breed = i;
      renderLobby();
    }
  }
}
buildBreedPicker($("breed-picker"));
buildBreedPicker($("lobby-breed-picker"));

// 選択中の種類の3Dプレビュー（タイトルとロビーで同じ要素を使い回す）
const previewEl = document.createElement("div");
previewEl.className = "breed-preview";
const previewCanvasWrap = document.createElement("div");
previewCanvasWrap.className = "breed-preview-canvas";
const previewText = document.createElement("div");
previewText.className = "breed-preview-text";
const previewName = document.createElement("p");
previewName.className = "breed-preview-name";
const previewDesc = document.createElement("p");
previewDesc.className = "breed-preview-desc";
const previewTag = document.createElement("span");
previewTag.className = "breed-preview-tag";
previewText.append(previewName, previewDesc, previewTag);
const prevArrow = document.createElement("button");
prevArrow.type = "button";
prevArrow.className = "breed-arrow prev";
prevArrow.textContent = "‹";
prevArrow.setAttribute("aria-label", "前のペンギン");
prevArrow.addEventListener("click", () =>
  selectBreed((selectedBreed + BREEDS.length - 1) % BREEDS.length));
const nextArrow = document.createElement("button");
nextArrow.type = "button";
nextArrow.className = "breed-arrow next";
nextArrow.textContent = "›";
nextArrow.setAttribute("aria-label", "次のペンギン");
nextArrow.addEventListener("click", () =>
  selectBreed((selectedBreed + 1) % BREEDS.length));
previewEl.append(prevArrow, previewCanvasWrap, previewText, nextArrow);
$("preview-slot-title").appendChild(previewEl);

let previewRenderer = null;
let previewScene = null;
let previewCamera = null;
let previewCat = null;
let previewHop = 0;
let previewLastNow = 0;
function initPreview() {
  if (previewRenderer) return;
  try {
  previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  previewRenderer.setPixelRatio(SOFTWARE_GL ? 0.6 :
    Math.min(window.devicePixelRatio, 2));
  previewRenderer.setSize(230, 190);
  previewRenderer.domElement.style.width = "100%";
  previewRenderer.domElement.style.height = "100%";
  if (THREE.SRGBColorSpace) previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
  previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  previewRenderer.toneMappingExposure = 1.04;
  previewCanvasWrap.appendChild(previewRenderer.domElement);
  previewScene = new THREE.Scene();
  // 正面〜斜めから顔が大きく見える向き
  previewCamera = new THREE.PerspectiveCamera(30, 230 / 190, 0.1, 50);
  // 顔の高さから正面寄りに見る(上から見下ろすと瞼が目に被って
  // 強膜リングとキャッチライトが読めなくなる)
  previewCamera.position.set(0.72, 1.10, 3.2);
  previewCamera.lookAt(-0.04, 0.86, 0);
  applyEnvironment(previewScene, previewRenderer, 0.58);
  previewRenderer.shadowMap.enabled = true;
  previewRenderer.shadowMap.type = THREE.PCFShadowMap;
  previewScene.add(new THREE.HemisphereLight(0xd6ecff, 0x9a8a76, 0.34));
  const sun = new THREE.DirectionalLight(0xffe3bd, 3.0);
  sun.position.set(3, 5, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SOFTWARE_GL ? 256 : 1024,
    SOFTWARE_GL ? 256 : 1024);
  sun.shadow.camera.left = -2.2; sun.shadow.camera.right = 2.2;
  sun.shadow.camera.top = 2.6; sun.shadow.camera.bottom = -1;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 14;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = SOFTWARE_GL ? 5 : 7;
  previewScene.add(sun, sun.target);
  const fillP = new THREE.DirectionalLight(0xd6ecff, 0.26);
  fillP.position.set(-4, 1.5, 3);
  previewScene.add(fillP);
  const rimP = new THREE.DirectionalLight(0xffd9c2, 0.32);
  rimP.position.set(-3, 2.5, -3);
  previewScene.add(rimP);
  // 六角クッションの台座（試合のタイルとおそろい）
  const disc = new THREE.Mesh(
    hexProfileGeometry(1.02, [[0.78, -0.2], [0.95, -0.08], [1.0, 0.02], [0.94, 0.09], [0.84, 0.12]], true, 0.04),
    naturalMat(0x9aa08f, { rim: 0.08, roughness: 0.92 }));
  disc.position.y = -0.1;
  disc.receiveShadow = true;
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 28),
    new THREE.MeshBasicMaterial({ color: 0x0c1611, map: blobTexture(),
      transparent: true, opacity: 0.78, depthWrite: false }));
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(0.02, 0.045, 0.02);
  shadowDisc.scale.set(1.05, 0.78, 1);
  previewScene.add(disc, shadowDisc);
  // 背景の埃と光の粒（被写界深度のボケとして小さく置く）
  for (let k = 0; k < 9; k++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: [0xffe9c9, 0xd6ecff, 0xffffff][k % 3],
      transparent: true, opacity: 0.28, depthWrite: false }));
    const a = k / 9 * Math.PI * 2;
    sp.position.set(Math.cos(a) * 1.45, 0.75 + Math.sin(a * 2) * 0.65, -0.9);
    sp.scale.setScalar(0.22 + (k % 3) * 0.12);
    sp.userData.phase = k * 1.3;
    previewScene.add(sp);
    (previewScene.userData.sparkles ??= []).push(sp);
  }
  } catch {
    previewRenderer = null;
  }
  if (previewScene) setPreviewBreed(selectedBreed);
  setTimeout(renderBreedIcons, SOFTWARE_GL ? 120 : 60);
}
function setPreviewBreed(i) {
  if (!previewScene) return;
  if (previewCat) previewScene.remove(previewCat);
  previewCat = makeCat(0, i, false, true);
  // プレビュー枠いっぱいに全身（足から飾りまで）が入る大きさ
  previewCat.scale.setScalar(0.89 / (previewCat.userData.baseScale || 1));
  previewScene.add(previewCat);
}
let previewFrame = 0;
let iconRendering = false;
(function previewLoop(now) {
  requestAnimationFrame(previewLoop);
  if (!previewRenderer || !previewCat || iconRendering) return;
  // ソフトウェアGLではプレビューを4フレームに1回だけ描く（試合描画を優先）
  if ((previewFrame++ & (SOFTWARE_GL ? 3 : 1)) !== 0 && previewHop <= 0) return;
  if (screen !== "title" && screen !== "lobby") { previewLastNow = now; return; }
  // 回転ホップは実時間で進める（低fpsでも後ろ向きのまま固まらない）
  const previewDt = previewLastNow
    ? Math.min(0.1, Math.max(0, (now - previewLastNow) / 1000)) : 0.034;
  previewLastNow = now;
  previewHop = Math.max(0, previewHop - previewDt * 2.0);
  const hop = Math.sin(previewHop * Math.PI) * 0.21;
  // 顔が見える範囲でゆっくり左右に揺れる（選択時は1回転ホップ）。
  // 呼吸・耳としっぽの遅れ・ときどき前脚を振る待機モーション
  const breathe = Math.sin(now * 0.0032);
  const sway = effectiveReduce() ? 0.35 : 1;
  // 体を斜めに向け、白い腹と羽と足が同時に見える姿勢にする
  previewCat.rotation.y = 0.42 + Math.sin(now * 0.0007) * 0.14 * sway
    + previewHop * Math.PI * 2 * sway;
  previewCat.position.y = hop + Math.max(0, breathe) * 0.012;
  const u = previewCat.userData;
  if (u.bodyG) {
    const hopStretch = Math.cos(previewHop * Math.PI) * (previewHop > 0 ? 0.13 : 0);
    u.bodyG.scale.set(
      (u.baseScale ?? 1) * (u.scaleXZ ?? 1) * (1 + breathe * 0.012 - hopStretch * 0.5),
      (u.baseScale ?? 1) * (1 - breathe * 0.008 + hopStretch),
      (u.baseScale ?? 1) * (u.scaleZ ?? 1) * (1 + breathe * 0.012 - hopStretch * 0.5));
  }
  if (u.tailSegs) u.tailSegs.forEach((seg, si) => {
    seg.rotation.x = (u.tailBaseX ?? -0.55) + Math.sin(now * 0.0042 - si * 0.85) * 0.16;
    seg.rotation.z = Math.sin(now * 0.005 - si * 0.8) * 0.3;
  });
  if (u.headG) {
    u.headG.rotation.z = Math.sin(now * 0.0019) * 0.07;
    u.headG.rotation.y = Math.sin(now * 0.0011) * 0.13;
    u.headG.rotation.x = Math.sin(now * 0.0026 + 1) * 0.035;
  }
  if (u.ears) u.ears.forEach((ear, ei) => {
    ear.rotation.x = (u.earBaseX ?? 0)
      + Math.sin(now * 0.0045 - 0.7 + ei * 2.4) * 0.06;
  });
  if (u.eyes) {
    const blinkCycle = (now * 0.001) % 3.6;
    const blinkAmt = blinkCycle < 0.18 ? Math.sin(blinkCycle / 0.18 * Math.PI) : 0;
    u.eyes.forEach((eye) => {
      const by = u.eyeBaseScaleY ?? 1;
      eye.scale.y = by * (1 - blinkAmt * 0.92);
    });
  }
  if (u.legs) {
    // 4秒に一度、右前脚を小さく振る
    const waveCycle = (now * 0.001) % 4.4;
    const wave = waveCycle > 3.4
      ? Math.sin((waveCycle - 3.4) / 1.0 * Math.PI) : 0;
    u.legs.forEach((leg, li) => {
      if (hop > 0.02) {
        leg.rotation.x = li < 2 ? -0.7 : 0.6;
        leg.rotation.z = 0;
      } else if (li === 1) {
        leg.rotation.x = -wave * 1.9;
        leg.rotation.z = -wave * (0.35 + Math.sin(now * 0.02) * 0.22);
      } else {
        leg.rotation.x = Math.sin(now * 0.0032 + li) * 0.03;
        leg.rotation.z = 0;
      }
    });
  }
  if (u.isPenguin) {
    // 待機のよちよち: 体を左右へ揺らし、足を交互に小さく踏む
    const stepPh = now * 0.0042 * sway;
    if (u.bodyG) u.bodyG.rotation.z = Math.sin(stepPh) * 0.07;
    u.feet.forEach((foot, fi) => {
      foot.rotation.x = Math.sin(stepPh + fi * Math.PI) * 0.30;
      foot.position.y = 0.10 + Math.max(0, Math.cos(stepPh + fi * Math.PI)) * 0.05;
    });
    u.flippers.forEach((flip, fi) => {
      if (previewHop > 0.02) {
        flip.rotation.z = (fi === 0 ? -1 : 1) * (0.9 + Math.sin(previewHop * Math.PI) * 0.8);
      }
    });
  }
  for (const sp of previewScene.userData.sparkles ?? []) {
    const tw = 0.2 + Math.sin(now * 0.004 + sp.userData.phase) * 0.08;
    sp.material.opacity = tw;
    sp.material.rotation = now * 0.0006 + sp.userData.phase;
  }
  previewRenderer.render(previewScene, previewCamera);
})(performance.now());
// 選択グリッドのアイコンを、プレビュー・試合中と同じ3Dペンギンの
// 顔アップ描画に差し替える（2D絵と3Dの画風差をなくす）。
// 1種ずつ空き時間に描き、終わるまではSVGアイコンのまま
let breedIconsDone = false;
function renderBreedIcons() {
  if (breedIconsDone || !previewRenderer) return;
  breedIconsDone = true;
  const iconScene = new THREE.Scene();
  applyEnvironment(iconScene, previewRenderer, 0.72);
  iconScene.add(new THREE.HemisphereLight(0xd6ecff, 0x9a8a76, 0.34));
  const sun = new THREE.DirectionalLight(0xffe3bd, 3.0);
  sun.position.set(3, 5, 4);
  iconScene.add(sun);
  const fill = new THREE.DirectionalLight(0xd6ecff, 0.26);
  fill.position.set(-4, 1.5, 3);
  iconScene.add(fill);
  const rim = new THREE.DirectionalLight(0xffd9c2, 0.48);
  rim.position.set(-3, 2.5, -3);
  iconScene.add(rim);
  const iconCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  // 種ごとの顔アップ構図 [中心の高さ, 見える範囲の一辺]（どちらも
  // 体の基準スケール=1での値。実際のカメラは品種スケールを掛ける）。
  // アイコン実寸は32px前後しかないので、顔が丸枠の大半を占める
  // まで寄せる（目1.525・くちばし1.415・頭頂1.83が基準）。腹は
  // 下端に少し見える程度にし、胸帯・マフラー・冠羽・帽子など
  // 種の見分けになる飾りだけ下端／上端に掛かるよう中心をずらす。
  const ICON_FRAME = [
    [1.50, 0.68], // コウテイ: オレンジ頬が左右いっぱい
    [1.47, 0.72], // アデリー: 白アイリング＋赤マフラーが下端
    [1.56, 0.72], // ジェンツー: 青キャップの天辺まで
    [1.50, 0.68], // ヒゲ: 白い顔と顎ひも
    [1.50, 0.78], // イワトビ: 黄色い冠羽が左右へ伸びるぶん少し引く
    [1.42, 0.76], // マゼラン: 胸帯の上の一本が下端に掛かる
    [1.43, 0.74], // フンボルト: ピンクの目元＋胸帯が下端
    [1.42, 0.76], // ケープ: 胸帯が下端に掛かる
    [1.50, 0.66], // コガタ: 頭横のリボンまで
    [1.50, 0.68], // キガシラ: 黄色い顔全体
    [1.58, 0.82], // ヒナ: ニット帽のポンポンまで中心を上げる
  ];
  let next = 0;
  // アイコン描画（生成＋描画＋webp化）は空き時間に1種ずつ。
  // タイトルのアニメーションやタップ応答を塞がない
  const idle = (fn) => {
    if (window.requestIdleCallback)
      window.requestIdleCallback(fn, { timeout: 900 });
    else window.setTimeout(fn, SOFTWARE_GL ? 30 : 16);
  };
  const step = () => {
    if (next >= BREEDS.length) return;
    const i = next++;
    try {
      const cat = makeCat(0, i, false, false);
      const u = cat.userData;
      // ほぼ正面（横を向くと片目・片頬が丸枠の縁に寄って切れ、
      // 小さい実寸では表情が読めなくなる）
      cat.rotation.y = 0.06;
      const s = u.baseScale || 1;
      const [cy, view] = ICON_FRAME[i] ?? [1.55, 0.86];
      // fov30°で一辺 view*s が見える距離。中心は顔の高さに置き、
      // カメラは少しだけ上から（目に瞼が被らない程度）
      const dist = view * s / (2 * Math.tan(THREE.MathUtils.degToRad(15)));
      iconCam.position.set(0, (cy + 0.06) * s, dist);
      iconCam.lookAt(0, cy * s, 0);
      iconScene.add(cat);
      iconRendering = true;
      const pr = previewRenderer.getPixelRatio();
      const iconSize = 192; // 実寸46px×DPR3でもぼやけない解像度
      previewRenderer.setPixelRatio(1);
      previewRenderer.setSize(iconSize, iconSize, false);
      previewRenderer.render(iconScene, iconCam);
      const url = previewRenderer.domElement.toDataURL("image/webp", 0.92);
      previewRenderer.setPixelRatio(pr);
      previewRenderer.setSize(230, 190, false);
      iconRendering = false;
      if (previewScene && previewCamera)
        previewRenderer.render(previewScene, previewCamera);
      iconScene.remove(cat);
      for (const { chips } of breedPickers) {
        const face = chips[i]?.querySelector(".breed-face");
        if (face) face.innerHTML =
          '<img alt="" src="' + url + '">';
      }
    } catch { iconRendering = false; }
    idle(step);
  };
  idle(step);
}
refreshBreedPickers();
game.setLocalBreed(selectedBreed);
setTimeout(initPreview, 180);
// 背景モデルが届いたら差し替える（ペンギンは最初から表示）
onModelsReady = () => {
  game.refreshModels();
  setPreviewBreed(selectedBreed);
  const pill = $("loading-pill");
  $("loading-text").textContent = "ペンギンの準備ができたよ";
  pill.classList.add("done");
  window.setTimeout(() => { pill.style.display = "none"; }, 650);
};
onPropsReady = () => { game.addPropModels(); };
if (modelsSettled) onPropsReady();
if (catSettled) onModelsReady();
else {
  $("loading-pill").style.display = "flex";
  window.setTimeout(() => {
    if (!modelsSettled) $("loading-text").textContent =
      "読み込み中…（先に遊び始めても大丈夫）";
  }, 6000);
}

// ---- 試合構成（人間＋CPUペンギンで12羽） ----
function matchConfig(roster, mySeat) {
  const bySeat = new Map(roster.map((e) => [e.seat, e]));
  const breeds = [];
  const names = [];
  const humans = [];
  for (let seat = 0; seat < CAT_COUNT; seat++) {
    const human = bySeat.get(seat);
    if (human) {
      humans.push(seat);
      breeds.push(human.breed);
      names.push((human.name || "").trim() ||
        (seat === mySeat ? "あなた" : BREEDS[human.breed].name + "P" + (seat + 1)));
    } else {
      breeds.push(BOT_BREEDS[seat % BOT_BREEDS.length]);
      names.push(NAMES[seat]);
    }
  }
  return { humans, breeds, names };
}

let lastStartAt = -10000;
function startSolo() {
  const nowMs = performance.now();
  if (nowMs - lastStartAt < 600) return; // 再戦・開始の連打で二重開始しない
  lastStartAt = nowMs;
  // 設定を開いたまま開始されたら閉じてポーズも解く
  const panel = document.getElementById("settings-panel");
  if (panel && !panel.hidden) {
    panel.hidden = true;
    game.pausedBySettings = false;
  }
  const cfg = matchConfig([{ seat: 0, breed: selectedBreed, name: ensureMyName() }], 0);
  setScreen("racing");
  game.startGame(Math.random() * 1e9 | 0, { mode: "solo", localIndex: 0, ...cfg });
  syncInput();
}

// ---- 入力同期（サーバーtickフレームの適用） ----
function sendNet(obj) {
  if (net.ws && net.ws.readyState === 1) {
    try { net.ws.send(JSON.stringify(obj)); return true; } catch {}
  }
  return false;
}

// サーバーと同じ1/16量子化（変化検知用）
function quantizeInput(mx, mz, jump, punch) {
  const q = (v) => Math.max(-16, Math.min(16, Math.round((Number(v) || 0) * 16))) / 16;
  let x = q(mx), z = q(mz);
  const len = Math.hypot(x, z);
  if (len > 1) {
    x = Math.round(x / len * 16) / 16;
    z = Math.round(z / len * 16) / 16;
  }
  return [x, z, (jump ? 1 : 0) | (punch ? 2 : 0)];
}

// 入力は量子化した値が変わった時だけ送る（サーバーの30ms制限に合わせ34ms間隔で
// 間引き、最新状態を必ず送る。ジャンプ/パンチはラッチで短いタップも落とさない）
function maybeSendInput() {
  if (net.phase !== "racing" || !net.ws || net.ws.readyState !== 1) return;
  const jump = jumpDown || net.jumpLatch;
  const punch = punchDown || net.punchLatch;
  const [mx, mz, flags] = quantizeInput(game.input.mx, game.input.mz, jump, punch);
  const key = mx + "," + mz + "," + flags;
  if (key === net.lastSentKey) {
    if (!jumpDown) net.jumpLatch = false;
    if (!punchDown) net.punchLatch = false;
    return;
  }
  const now = performance.now();
  if (now - net.lastSentAt < 34) return; // 定期送信で最新状態が送られる
  net.lastSentAt = now;
  net.lastSentKey = key;
  sendNet({ t: "input", mx, mz, jump: !!(flags & 1), punch: !!(flags & 2) });
  if (!jumpDown) net.jumpLatch = false;
  if (!punchDown) net.punchLatch = false;
}

function maybeSendFinish() {
  if (net.phase !== "racing" || net.finishSent) return;
  if (game.game.phase !== "done" || !amHost()) return;
  net.finishSent = true;
  const placements = [...game.game.cats]
    .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99))
    .map((c) => c.id);
  sendNet({ t: "finish", placements });
}

function seatName(seat) {
  const entry = net.roster.find((e) => e.seat === seat);
  return (entry?.name || "").trim() || "P" + (seat + 1);
}
function onAiChanged(prev) {
  for (const seat of net.aiSeats) {
    if (!prev.has(seat) && seat !== net.seat)
      showMessage(seatName(seat) + "が切断。CPUペンギンが引き継ぎました", 1.6);
  }
  for (const seat of prev) {
    if (!net.aiSeats.has(seat) && seat !== net.seat)
      showMessage(seatName(seat) + "が戻ってきました", 1.2);
  }
  maybeSendFinish(); // ホストが離脱していたら次の席が終了を申告する
}

// 1 tick分のフレームを適用する（入力状態の保持＋AI切り替え＋sim 3 step）
function applyFrame(frame, silent) {
  if (frame.ai) {
    const prev = net.aiSeats;
    net.aiSeats = new Set(frame.ai);
    if (!silent) onAiChanged(prev);
  }
  for (const [seat, input] of Object.entries(frame.inputs || {})) {
    net.curInputs[seat] = input;
  }
  const inputsBySeat = {};
  for (const entry of net.roster) {
    const a = net.curInputs[entry.seat] || [0, 0, 0];
    inputsBySeat[entry.seat] = {
      mx: a[0], mz: a[1], jump: !!(a[2] & 1), punch: !!(a[2] & 2)
    };
  }
  game.stepNetTick(inputsBySeat, net.aiSeats, silent);
  net.nextTick = frame.tick + 1;
  if (game.game.phase === "done") maybeSendFinish();
}

// 毎描画フレーム: 入力遅延バッファ（150ms）分たまったtickから順に適用する。
// フレームが届いていないtickはsimを止めて待つ（欠けたまま進めると全員とずれる）。
function applyDueTicks() {
  if (net.replaying) return;
  if (net.phase === "racing" && netConnected() && net.lastFrameAt
      && performance.now() - net.lastFrameAt > 3000 && !net.stallPill) {
    net.stallPill = true;
    setConnPill("相手の入力を待っています…（通信が不安定です）", true);
  }
  let guard = 0;
  while (guard++ < 30) {
    const frame = net.frames.get(net.nextTick);
    if (!frame) break;
    if (!net.finished && net.latestTick < net.nextTick + net.delayTicks) break;
    net.frames.delete(net.nextTick);
    applyFrame(frame, false);
  }
}
game.netDriver = applyDueTicks;

function startNetMatch(seed, roster) {
  net.roster = roster;
  net.phase = "racing";
  net.finished = false;
  net.finishSent = false;
  net.pendingAutoStart = false;
  net.frames.clear();
  net.latestTick = -1;
  net.nextTick = 0;
  net.curInputs = {};
  net.aiSeats = new Set();
  net.lastSentKey = "";
  net.jumpLatch = false;
  net.punchLatch = false;
  net.lastFrameAt = performance.now();
  net.stallPill = false;
  const cfg = matchConfig(roster, net.seat);
  spectateBar.style.display = "none";
  setScreen("racing");
  game.startGame(seed, { mode: "net", localIndex: net.seat, ...cfg });
  syncInput();
}

// 再接続: seedでsimを作り直し、入力ログをリプレイして現在tickまで早送りする
function onReplay(msg) {
  startNetMatch(msg.seed, msg.roster);
  net.replaying = true;
  for (const frame of msg.frames || []) {
    net.frames.set(frame.tick, frame);
    net.latestTick = Math.max(net.latestTick, frame.tick);
  }
  showMessage("再接続しました。試合に復帰中…", 1.8);
  // 入力遅延バッファ分を残して追いつく（重ければ分割して進める）
  const target = Math.max(-1, net.latestTick - net.delayTicks);
  const stepChunk = () => {
    if (!net.token) { net.replaying = false; return; }
    let guard = 0;
    while (net.nextTick <= target && guard++ < 240) {
      const frame = net.frames.get(net.nextTick);
      if (!frame) break;
      net.frames.delete(net.nextTick);
      applyFrame(frame, true);
    }
    if (net.nextTick <= target && net.frames.has(net.nextTick)) {
      window.setTimeout(stepChunk, 0);
      return;
    }
    net.replaying = false;
    game.netPrev = null;
    const me = game.game.cats[net.seat];
    if (game.game.phase !== "done" && me && !me.alive) {
      spectateText.textContent = (me.placement ?? "") + "位・観戦中";
      $("spectate-again").style.display = "none";
      spectateBar.style.display = "flex";
    }
    if (game.game.phase === "done") maybeSendFinish();
  };
  stepChunk();
}

// ---- ロビー表示 ----
function renderLobby() {
  lobbyCode.textContent = net.code || "----";
  lobbyPlayers.innerHTML = "";
  const bySeat = new Map(net.roster.map((e) => [e.seat, e]));
  for (let seat = 0; seat < CAT_COUNT; seat++) {
    const entry = bySeat.get(seat);
    const li = document.createElement("li");
    li.style.animationDelay = (seat * 0.04) + "s";
    const slot = document.createElement("span");
    slot.className = "p-slot";
    slot.textContent = "P" + (seat + 1);
    if (!entry) {
      li.className = "cpu-row";
      const cpuBreed = BOT_BREEDS[seat % BOT_BREEDS.length];
      const face = document.createElement("span");
      face.className = "p-face";
      face.innerHTML = breedFaceSVG(cpuBreed);
      const label = document.createElement("span");
      label.className = "p-name";
      label.textContent = "CPUペンギン";
      const sub = document.createElement("span");
      sub.className = "p-breed";
      sub.textContent = BREEDS[cpuBreed].name;
      li.append(face, slot, label, sub);
    } else {
      const isMe = seat === net.seat;
      if (isMe) li.className = "me";
      if (!entry.connected) li.classList.add("off");
      const dot = document.createElement("span");
      dot.className = "p-face";
      dot.innerHTML = breedFaceSVG(entry.breed);
      const label = document.createElement("span");
      label.className = "p-name";
      label.textContent = (entry.name || "").trim() ||
        (isMe ? "あなた" : BREEDS[entry.breed].name + "P" + (seat + 1));
      label.title = label.textContent;
      const sub = document.createElement("span");
      sub.className = "p-breed";
      sub.textContent = BREEDS[entry.breed].name;
      li.append(dot, slot, label, sub);
      const badges = [];
      if (entry.host && isMe) badges.push(["ホスト・あなた", ""]);
      else if (entry.host) badges.push(["ホスト", ""]);
      else if (isMe) badges.push(["あなた", ""]);
      if (!entry.connected) badges.push(["切断中", "off"]);
      else if (entry.ready) badges.push(["準備OK", "ready"]);
      else badges.push(["準備中", "wait"]);
      for (const [text, cls] of badges) {
        const badge = document.createElement("span");
        badge.className = "p-badge" + (cls ? " " + cls : "");
        badge.textContent = text;
        li.appendChild(badge);
      }
    }
    lobbyPlayers.appendChild(li);
  }
  const host = amHost();
  lobbyStartBtn.style.display = host ? "block" : "none";
  {
    const humans = net.roster.filter((e) => e.connected).length;
    lobbyStartBtn.textContent = net.phase === "finished"
      ? "同じメンバーでもういちど！"
      : "対戦スタート！（" + humans + "人＋CPU" + (CAT_COUNT - humans) + "羽）";
  }
  lobbyStartBtn.classList.toggle("ready-pulse", host && net.roster.length >= 2);
  const readyBtn = $("lobby-ready");
  const connectedNow = netConnected();
  lobbyStartBtn.disabled = !connectedNow;
  readyBtn.disabled = !connectedNow;
  lobbyStartBtn.style.opacity = connectedNow ? "" : "0.55";
  readyBtn.style.opacity = connectedNow ? "" : "0.55";
  readyBtn.textContent = !connectedNow ? "接続が戻ると準備できます"
    : net.ready ? "準備OK！（押すと取消）" : "準備OKにする";
  readyBtn.classList.toggle("on", net.ready);
  readyBtn.setAttribute("aria-pressed", String(net.ready));
  const connected = net.roster.filter((e) => e.connected).length;
  const readyCount = net.roster.filter((e) => e.connected && e.ready).length;
  const votes = rematchVotes();
  lobbyStatus.textContent = !connectedNow && net.token
    ? "接続が切れました。再接続中…（席は保持されています）"
    : net.phase === "finished"
    ? (host ? "試合終了。再戦希望 " + votes.yes + "/" + votes.total +
              "人。「同じメンバーでもういちど」で再戦できます"
            : "試合終了。再戦希望 " + votes.yes + "/" + votes.total +
              "人。ホストの再戦を待っています…（結果画面で投票できます）")
    : host
      ? "参加者 " + connected + "人／12席（準備OK " + readyCount + "人）。番号を伝えて参加してもらおう。集まったらスタート！"
      : "ホストの開始を待っています…（参加者 " + connected + "人／12席・準備OK " + readyCount + "人）ペンギンはここで変えられます";
  updateAgainButton();
  renderResultNet();
}

// ---- 接続まわり（WebSocket / 席トークン再接続） ----
function cleanupNet() {
  clearSavedSeat();
  setRoomQuery("");
  setConnPill("");
  window.clearTimeout(net.joinTimer);
  window.clearTimeout(net.reconnectTimer);
  window.clearTimeout(net.replayTimer);
  net.intentionalClose = true;
  if (net.ws) {
    const ws = net.ws;
    net.ws = null;
    try { ws.close(); } catch {}
  }
  net.code = "";
  net.seat = -1;
  net.token = "";
  net.roster = [];
  net.phase = "";
  net.ready = false;
  net.welcomed = false;
  net.awaitingWelcome = false;
  net.joinWasToken = false;
  net.autoCode = false;
  net.createRetries = 0;
  net.reconnectDelay = 1000;
  net.reconnectTries = 0;
  net.startSentAt = 0;
  net.lastFrameAt = 0;
  net.stallPill = false;
  net.frames.clear();
  net.latestTick = -1;
  net.nextTick = 0;
  net.curInputs = {};
  net.aiSeats = new Set();
  net.finished = false;
  net.finishSent = false;
  net.pendingAutoStart = false;
  net.replaying = false;
  net.lastSentKey = "";
  net.jumpLatch = false;
  net.punchLatch = false;
}
function backToTitle(statusText) {
  cleanupNet();
  game.toTitle(selectedBreed);
  roomStatus.textContent = statusText ?? "";
  setScreen("title");
}

function openSocket(joinMsg) {
  if (!net.welcomed)
    setConnPill(joinMsg.token ? "前回の席に戻っています…" : "部屋に接続中…");
  const ws = new WebSocket(NET_URL + net.code);
  net.ws = ws;
  net.awaitingWelcome = true;
  net.joinWasToken = !!joinMsg.token;
  ws.onopen = () => {
    if (net.ws !== ws) return;
    try { ws.send(JSON.stringify({ t: "join", ...joinMsg })); } catch {}
  };
  ws.onmessage = (ev) => {
    if (net.ws !== ws) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg && typeof msg.t === "string") handleNetMessage(msg);
  };
  ws.onclose = () => {
    if (net.ws !== ws) return;
    net.ws = null;
    onSocketClose();
  };
  ws.onerror = () => {
    try { ws.close(); } catch {}
  };
}

function onSocketClose() {
  if (net.intentionalClose) return;
  if (!net.welcomed || !net.token) {
    backToTitle("部屋に接続できませんでした。通信と番号を確認してください。");
    return;
  }
  // 切断しても席は保持される。指数バックオフでトークン再接続する。
  net.reconnectTries++;
  const triesText = net.reconnectTries > 1
    ? "（" + net.reconnectTries + "回目）" : "";
  const longText = net.reconnectTries >= 6
    ? "戻れないときはタイトルから入り直してね。" : "";
  setConnPill("接続が切れました。再接続中…" + triesText
    + "（席は保持されています）" + longText, true);
  showMessage("接続が切れました。再接続中…", 2.5);
  if (screen === "lobby") renderLobby();
  window.clearTimeout(net.reconnectTimer);
  const delay = net.reconnectDelay;
  net.reconnectDelay = Math.min(8000, net.reconnectDelay * 2);
  net.reconnectTimer = window.setTimeout(() => {
    if (net.intentionalClose || !net.token) return;
    openSocket({ token: net.token, breed: selectedBreed, name: cleanPlayerName(playerNameInput.value) });
  }, delay);
}

// ---- ユーザー名（部屋を作る側も入る側も。空欄ならペンギンっぽい名前を自動で） ----
const AUTO_CAT_NAMES = [
  "ぺんた", "ぎん", "うみ", "ゆき", "こおり", "まる", "ぽん", "だいふく",
  "もなか", "さくら", "うめ", "ぷりん", "まろん", "ここあ", "みるく",
  "らて", "くるみ", "あんず", "ゆず", "もち"
];
function cleanPlayerName(v) {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 12);
}
function ensureMyName() {
  let name = cleanPlayerName(playerNameInput.value);
  if (!name) {
    name = AUTO_CAT_NAMES[Math.floor(Math.random() * AUTO_CAT_NAMES.length)];
    playerNameInput.value = name;
  }
  try { localStorage.setItem("nekoten-username", name); } catch {}
  return name;
}
try {
  const savedName = cleanPlayerName(localStorage.getItem("nekoten-username"));
  if (savedName) playerNameInput.value = savedName;
} catch {}
playerNameInput.addEventListener("input", () => {
  try {
    const v = cleanPlayerName(playerNameInput.value);
    if (v) localStorage.setItem("nekoten-username", v);
    else localStorage.removeItem("nekoten-username");
  } catch {}
});
playerNameInput.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") playerNameInput.blur();
});

// サーバー応答をそのまま信じない: 席・種類・名前を検証してから使う
// （壊れたrosterで描画が落ちるのを防ぐ。プロトコル自体は変えない）
function sanitizeRoster(roster) {
  if (!Array.isArray(roster)) return null;
  const seen = new Set();
  const out = [];
  for (const e of roster) {
    if (!e || !Number.isInteger(e.seat) || e.seat < 0 || e.seat >= CAT_COUNT
        || seen.has(e.seat)) continue;
    seen.add(e.seat);
    out.push({
      seat: e.seat,
      breed: Number.isInteger(e.breed) && BREEDS[e.breed] ? e.breed : 0,
      name: cleanPlayerName(e.name),
      connected: !!e.connected, ready: !!e.ready, host: !!e.host,
      ai: !!e.ai
    });
  }
  return out;
}
const NET_ERROR_TEXT = {
  room_exists: "その部屋番号は使用中です。別の番号で作ってね。",
  room_not_found: "その部屋が見つかりません。番号を確認してね。",
  racing: "その部屋は試合中です。終わるまで待つか、別の部屋へどうぞ。",
  full: "その部屋は満席です（12席）。別の部屋へどうぞ。",
  not_host: "開始できるのはホストだけです",
  invalid_token: "前回の席に戻れませんでした。もう一度参加してね。",
  bad_message: "通信の形式が合いませんでした。入り直してね。",
  rate_limited: "操作が速すぎます。少し待ってからもう一度どうぞ。"
};
function netConnected() {
  return !!(net.ws && net.ws.readyState === 1 && net.welcomed);
}
function connectRoom(code, create, autoCode = false) {
  cleanupNet();
  net.intentionalClose = false;
  net.code = code;
  net.autoCode = autoCode;
  if (!autoCode) net.createRetries = 0;
  roomStatus.textContent = create
    ? "部屋" + code + "を作成中…"
    : "部屋" + code + "に接続中…";
  openSocket({ create, breed: selectedBreed, name: ensureMyName() });
  net.joinTimer = window.setTimeout(() => {
    if (!net.welcomed) {
      backToTitle(create
        ? "部屋を作れませんでした。通信を確認してもう一度どうぞ。"
        : "部屋" + code + "が見つかりません。番号を確認してください。");
    }
  }, 12000);
}

function randomRoomCode() {
  return String(Math.floor(Math.random() * 10000)).padStart(4, "0");
}
function createRoom() {
  if (net.awaitingWelcome) {
    roomStatus.textContent = "接続中です。少し待ってね…";
    return;
  }
  let code = roomCodeInput.value.trim();
  const autoCode = !code;
  if (autoCode) {
    code = randomRoomCode();
    roomCodeInput.value = code;
    syncCodeCells();
  }
  if (!/^\d{4}$/.test(code)) {
    roomStatus.textContent = "部屋番号は4桁の数字で入力してください（空欄ならランダム）。";
    return;
  }
  connectRoom(code, true, autoCode);
}
function joinRoom() {
  if (net.awaitingWelcome) {
    roomStatus.textContent = "接続中です。少し待ってね…";
    return;
  }
  const code = roomCodeInput.value.trim();
  if (!/^\d{4}$/.test(code)) {
    roomStatus.textContent = "参加する部屋番号（4桁）を入力してください。";
    return;
  }
  connectRoom(code, false, false);
}
function leaveRoom() {
  sendNet({ t: "leave" });
  backToTitle("");
}

function handleNetMessage(msg) {
  switch (msg.t) {
    case "welcome": {
      const roster = sanitizeRoster(msg.roster);
      if (!roster || !Number.isInteger(msg.seat)
          || msg.seat < 0 || msg.seat >= CAT_COUNT
          || typeof msg.token !== "string" || !msg.token
          || !["lobby", "racing", "finished"].includes(msg.phase)) {
        backToTitle("部屋の応答を読み取れませんでした。もう一度どうぞ。");
        break;
      }
      if (net.joinWasToken && net.seat >= 0 && msg.seat !== net.seat) {
        backToTitle("前回の席に戻れませんでした。もう一度部屋を作るか参加してください。");
        break;
      }
      window.clearTimeout(net.joinTimer);
      net.awaitingWelcome = false;
      net.reconnectTries = 0;
      net.seat = msg.seat;
      net.token = msg.token;
      net.roster = roster;
      net.phase = msg.phase;
      net.delayTicks = msg.inputDelayTicks ?? 3;
      net.welcomed = true;
      net.reconnectDelay = 1000;
      const me = roster.find((e) => e.seat === msg.seat);
      if (me) {
        net.ready = !!me.ready;
        if (me.breed !== selectedBreed) {
          selectedBreed = me.breed;
          refreshBreedPickers();
        }
      }
      roomStatus.textContent = "";
      setConnPill("");
      saveSeat();
      setRoomQuery(net.code);
      if (msg.phase === "racing") {
        // 続いてreplayが届き、そこで試合画面へ復帰する。
        // 来なければ無言で固まらず、理由を出してタイトルへ戻す
        showMessage("再接続しました。試合に復帰中…", 2.5);
        window.clearTimeout(net.replayTimer);
        net.replayTimer = window.setTimeout(() => {
          if (net.phase === "racing" && screen !== "racing")
            backToTitle("試合に復帰できませんでした。もう一度参加してください。");
        }, 8000);
      } else if (msg.phase === "finished" && screen === "result") {
        renderLobby();
      } else {
        renderLobby();
        setScreen("lobby");
      }
      break;
    }
    case "lobby": {
      const roster = sanitizeRoster(msg.roster);
      if (!roster || !["lobby", "racing", "finished"].includes(msg.phase)) break;
      net.roster = roster;
      net.phase = msg.phase;
      const me = roster.find((e) => e.seat === net.seat);
      if (me) net.ready = !!me.ready;
      renderLobby();
      if (msg.phase === "lobby") {
        if (screen === "result" || screen === "racing") setScreen("lobby");
        if (net.pendingAutoStart && amHost()) {
          net.pendingAutoStart = false;
          sendNet({ t: "start" });
        }
      }
      break;
    }
    case "start": {
      const roster = sanitizeRoster(msg.roster);
      if (!roster || !Number.isFinite(msg.seed)) {
        showMessage("試合開始の情報を読み取れませんでした", 2);
        break;
      }
      startNetMatch(msg.seed, roster);
      showMessage("部屋" + net.code + " 対戦スタート！金色▼があなた", 1.6);
      break;
    }
    case "frame": {
      if (!Number.isInteger(msg.tick) || msg.tick < 0) break;
      net.frames.set(msg.tick, msg);
      net.latestTick = Math.max(net.latestTick, msg.tick);
      net.lastFrameAt = performance.now();
      if (net.stallPill) { net.stallPill = false; setConnPill(""); }
      break;
    }
    case "replay": {
      const roster = sanitizeRoster(msg.roster);
      if (!roster || !Number.isFinite(msg.seed) || !Array.isArray(msg.frames)) {
        showMessage("再接続の情報を読み取れませんでした", 2);
        break;
      }
      window.clearTimeout(net.replayTimer);
      onReplay({ ...msg, roster,
        frames: msg.frames.filter((f) => f && Number.isInteger(f.tick)) });
      net.lastFrameAt = performance.now();
      break;
    }
    case "finished": {
      if (msg.roster) net.roster = sanitizeRoster(msg.roster) ?? net.roster;
      net.finished = true;
      // 残りのフレームを遅延バッファなしで適用して結果を確定する
      let guard = 0;
      while (guard++ < 600) {
        const frame = net.frames.get(net.nextTick);
        if (!frame) break;
        net.frames.delete(net.nextTick);
        applyFrame(frame, false);
        if (game.game.phase === "done") break;
      }
      net.phase = "finished";
      if (game.game.phase !== "done") game.forceFinish(msg.result?.placements);
      renderLobby();
      break;
    }
    case "error": {
      const text = NET_ERROR_TEXT[msg.code]
        || (typeof msg.message === "string" && /[ぁ-んァ-ヶ一-龠]/.test(msg.message)
          ? msg.message : null);
      if (net.awaitingWelcome) {
        if (msg.code === "room_exists" && net.autoCode && net.createRetries < 5) {
          // ランダム番号が使用中なら別の番号で作り直す
          net.createRetries++;
          const code = randomRoomCode();
          roomCodeInput.value = code;
          syncCodeCells();
          const retries = net.createRetries;
          connectRoom(code, true, true);
          net.createRetries = retries;
          return;
        }
        backToTitle(net.joinWasToken && msg.code !== "invalid_token"
          ? "部屋が終了しました。もう一度部屋を作るか参加してください。"
          : (text || "参加できませんでした。番号と通信を確認してね。"));
      } else if (msg.code === "not_host") {
        showMessage(text, 1.4);
        renderLobby();
      } else {
        showMessage(text || "通信エラーが起きました。少し待ってね", 1.8);
      }
      break;
    }
    default:
      break; // pong等は無視
  }
}

$("create-room").addEventListener("click", createRoom);
$("join-room").addEventListener("click", joinRoom);
function syncCodeCells() {
  const v = roomCodeInput.value;
  [...$("code-cells").children].forEach((cell, i) => {
    cell.textContent = v[i] ?? "";
    cell.className = v[i] ? "filled" : i === v.length ? "next" : "";
  });
  $("join-room").classList.toggle("ready", v.length === 4);
}
roomCodeInput.addEventListener("input", () => {
  roomCodeInput.value = roomCodeInput.value.replace(/\D/g, "").slice(0, 4);
  syncCodeCells();
  if (roomCodeInput.value.length === 4)
    roomStatus.textContent = "4桁そろいました。「参加する」か「部屋を作る」を押してね";
  else if (roomStatus.textContent.startsWith("4桁")) roomStatus.textContent = "";
});
roomCodeInput.addEventListener("focus", () => {
  $("keypad").hidden = false;
  window.setTimeout(() =>
    roomCodeInput.closest(".room-card")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
});
$("keypad").addEventListener("click", (e) => {
  const key = e.target?.dataset?.key;
  if (!key) return;
  if (key === "clear") roomCodeInput.value = "";
  else if (key === "back") roomCodeInput.value = roomCodeInput.value.slice(0, -1);
  else if (roomCodeInput.value.length < 4) roomCodeInput.value += key;
  roomCodeInput.dispatchEvent(new Event("input"));
  game.beep(620, 0.05, "triangle", 0.04);
});
syncCodeCells();
// 招待リンク (?room=1234 / #room=1234) で開いたら番号を入れて参加導線を強調する。
// 前回の席が同じ部屋なら、招待より席復帰を優先する（下の復帰処理）。
let invitedRoom = "";
try {
  const fromQuery = new URLSearchParams(window.location.search).get("room");
  const fromHash = new URLSearchParams(
    window.location.hash.replace(/^#/, "")).get("room");
  const roomParam = [fromQuery, fromHash].find((v) => v && /^\d{4}$/.test(v));
  if (!roomParam && (fromQuery || fromHash)) {
    roomStatus.textContent =
      "招待リンクの部屋番号が読み取れませんでした。4桁の番号を入れてね";
  }
  if (roomParam) {
    invitedRoom = roomParam;
    roomCodeInput.value = roomParam;
    syncCodeCells();
    roomStatus.textContent = "部屋" + roomParam + "への招待です。ユーザー名を決めて「参加する」を押してね";
    roomStatus.closest(".room-card")?.classList.add("invited");
    const joinBtn = $("join-room");
    joinBtn.classList.add("invited");
    joinBtn.textContent = "部屋" + roomParam + "に参加する";
  }
} catch {}
// リロード時の席復帰（招待リンクが別部屋を指すときは招待を優先）
try {
  const saved = loadSavedSeat();
  if (saved && (!invitedRoom || invitedRoom === saved.code)) {
    if (saved.name && !cleanPlayerName(playerNameInput.value))
      playerNameInput.value = saved.name;
    if (Number.isInteger(saved.breed) && BREEDS[saved.breed] &&
        saved.breed !== selectedBreed)
      selectBreed(saved.breed);
    net.intentionalClose = false;
    net.code = saved.code;
    net.token = saved.token;
    if (Number.isInteger(saved.seat)) net.seat = saved.seat;
    roomCodeInput.value = saved.code;
    syncCodeCells();
    roomStatus.textContent = "前回の部屋" + saved.code + "の席に戻っています…";
    openSocket({ token: saved.token, breed: selectedBreed,
      name: cleanPlayerName(playerNameInput.value) });
    net.joinTimer = window.setTimeout(() => {
      if (!net.welcomed)
        backToTitle("前回の部屋に戻れませんでした。もう一度部屋を作るか参加してください。");
    }, 12000);
  }
} catch {}
new MutationObserver(() => {
  if (!roomStatus.textContent) return;
  const card = roomStatus.closest(".room-card");
  if (!card) return;
  card.classList.remove("shake");
  void card.offsetWidth;
  card.classList.add("shake");
}).observe(roomStatus, { childList: true, characterData: true, subtree: true });
roomCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") joinRoom();
  e.stopPropagation();
});
lobbyStartBtn.addEventListener("click", () => {
  if (!amHost()) return;
  if (!netConnected()) {
    lobbyStatus.textContent = "接続が切れています。再接続してから開始してね。";
    return;
  }
  const nowMs = performance.now();
  if (nowMs - net.startSentAt < 2500) return; // 連打で二重に送らない
  net.startSentAt = nowMs;
  if (sendNet({ t: "start" }))
    lobbyStatus.textContent = "試合を開始しています…";
});
$("lobby-ready").addEventListener("click", () => {
  if (!netConnected()) {
    lobbyStatus.textContent = "接続が切れています。再接続してから準備してね。";
    return;
  }
  const next = !net.ready;
  if (!sendNet({ t: "ready", ready: next })) return;
  net.ready = next;
  renderLobby();
  game.beep(net.ready ? 880 : 520, 0.09, "triangle", 0.06);
});
$("lobby-leave").addEventListener("click", leaveRoom);
async function copyText(text, okMsg, fallbackMsg) {
  try {
    await navigator.clipboard.writeText(text);
    lobbyStatus.textContent = okMsg;
    return true;
  } catch {
    lobbyStatus.textContent = fallbackMsg;
    return false;
  }
}
$("lobby-copy").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  const ok = await copyText(
    "ぺんてん！部屋番号 " + net.code + " で対戦しよう。" +
    "タイトル画面の「部屋番号で対戦」に " + net.code + " を入れて「参加する」を押してね",
    "招待文をコピーしました。相手に送って参加してもらおう。",
    "部屋番号は " + net.code + " です。相手に伝えて参加してもらおう。");
  if (ok) {
    const orig = btn.textContent;
    btn.textContent = "コピーした！";
    window.setTimeout(() => { btn.textContent = orig; }, 1600);
  }
});
$("lobby-code").addEventListener("click", () => {
  copyText(net.code,
    "部屋番号 " + net.code + " をコピーしました。",
    "部屋番号は " + net.code + " です。");
});
window.addEventListener("beforeunload", () => {
  saveSeat(); // リロード後に同じ席へ戻れるように
  try { net.ws?.close(); } catch {}
});
window.addEventListener("offline", () => {
  if (net.token) setConnPill("オフラインです。接続が戻ると自動で再接続します", true);
});
window.addEventListener("online", () => {
  if (net.token && !net.ws && !net.intentionalClose) {
    window.clearTimeout(net.reconnectTimer);
    net.reconnectDelay = 1000;
    setConnPill("再接続中…（席は保持されています）", true);
    openSocket({ token: net.token, breed: selectedBreed,
      name: cleanPlayerName(playerNameInput.value) });
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") { saveSeat(); return; }
  // 画面に戻った瞬間に切断していたら、バックオフを待たず再接続する
  if (net.token && !net.ws && !net.intentionalClose) {
    window.clearTimeout(net.reconnectTimer);
    net.reconnectDelay = 1000;
    setConnPill("再接続中…（席は保持されています）", true);
    openSocket({ token: net.token, breed: selectedBreed,
      name: cleanPlayerName(playerNameInput.value) });
  }
});

// 入力: キーボード＋フローティングスティック＋ジャンプボタン
const keys = {};
let stick = null; // {id, ox, oy, mx, mz}
let jumpDown = false;
let punchDown = false;
let prevJumpDown = false;
let prevPunchDown = false;

function syncInput() {
  let mx = 0, mz = 0;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (keys.KeyW || keys.ArrowUp) mz -= 1;
  if (keys.KeyS || keys.ArrowDown) mz += 1;
  if (stick) {
    mx = stick.mx;
    mz = stick.mz;
  } else {
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; } // 斜めだけ速くならない
  }
  game.input.mx = mx;
  game.input.mz = mz;
  game.input.jump = jumpDown;
  game.input.punch = punchDown;
  if (jumpDown && !prevJumpDown) net.jumpLatch = true;
  if (punchDown && !prevPunchDown) net.punchLatch = true;
  prevJumpDown = jumpDown;
  prevPunchDown = punchDown;
  maybeSendInput();
}
// 間引かれた入力の最新状態と、ラッチ解除を定期的に送る
window.setInterval(() => {
  if (net.phase === "racing") maybeSendInput();
}, 34);

window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code] = true;
  if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code))
    hideTouchHint(true);
  if (e.code === "Space") {
    setJump(true);
    e.preventDefault();
  }
  if (e.code === "KeyF" || e.code === "KeyJ") setPunch(true);
  syncInput();
});
window.addEventListener("keyup", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code] = false;
  if (e.code === "Space") setJump(false);
  if (e.code === "KeyF" || e.code === "KeyJ") setPunch(false);
  syncInput();
});

// 左側タッチでフローティングスティック（触れている間だけ表示）
stage.addEventListener("pointerdown", (e) => {
  if (screen !== "racing") return;
  if (stick) return; // 既に1本出ている間は追加しない
  if (e.clientX > window.innerWidth * 0.5) return; // 左半分全体（縦・横とも）
  stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, mx: 0, mz: 0 };
  const r = 62; // #stick 124px の半径。画面端でもはみ出さない位置に寄せる
  stickEl.style.display = "block";
  stickEl.style.left = Math.min(Math.max(e.clientX - r, 4), window.innerWidth - 2 * r - 4) + "px";
  stickEl.style.top = Math.min(Math.max(e.clientY - r, 4), window.innerHeight - 2 * r - 4) + "px";
  stickKnob.style.transform = "translate(-50%, -50%)";
  try { stage.setPointerCapture(e.pointerId); } catch {}
  syncInput();
});
stage.addEventListener("pointermove", (e) => {
  if (!stick || e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox;
  let dy = e.clientY - stick.oy;
  const d = Math.hypot(dx, dy);
  const max = 46;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
  }
  const dead = 7;
  if (d > 18) hideTouchHint(true); // ドラッグ移動を覚えたらヒント卒業
  // デッドゾーンの段差をなくし、弱い倒しではゆっくり・深く倒すと最大になる曲線
  if (d < dead) { stick.mx = 0; stick.mz = 0; }
  else {
    const mag = Math.pow(Math.min(1, (d - dead) / (max - dead)), 1.18);
    stick.mx = dx / d * mag;
    stick.mz = dy / d * mag;
  }
  stickKnob.style.transform =
    "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
  syncInput();
});
function stickEnd(e) {
  if (!stick || e.pointerId !== stick.id) return;
  stick = null;
  stickEl.style.display = "none";
  syncInput();
}
stage.addEventListener("pointerup", stickEnd);
stage.addEventListener("pointercancel", stickEnd);
// 指がボタン上や画面外で離れても必ず消えるよう window でも受ける
window.addEventListener("pointerup", stickEnd);
window.addEventListener("pointercancel", stickEnd);
window.addEventListener("blur", () => {
  if (!stick) return;
  stick = null;
  stickEl.style.display = "none";
  syncInput();
});

function setJump(down) {
  jumpDown = down;
  jumpBtn.classList.toggle("pressed", down);
  syncInput();
}
jumpBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  setJump(true);
});
jumpBtn.addEventListener("pointerup", () => setJump(false));
jumpBtn.addEventListener("pointerleave", () => setJump(false));
jumpBtn.addEventListener("pointercancel", () => setJump(false));

function setPunch(down) {
  punchDown = down;
  punchBtn.classList.toggle("pressed", down);
  if (down) learnPunch();
  syncInput();
}
punchBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  setPunch(true);
});
punchBtn.addEventListener("pointerup", () => setPunch(false));
punchBtn.addEventListener("pointerleave", () => setPunch(false));
punchBtn.addEventListener("pointercancel", () => setPunch(false));

function startRace() {
  if (net.token) {
    if (net.phase === "finished" && !amHost() && screen === "result") {
      // 非ホストは結果画面のまま再戦に投票する（readyフラグを流用）
      if (!netConnected()) {
        showMessage("接続が切れています。再接続してから投票してね", 1.8);
        return;
      }
      const next = !net.ready;
      if (!sendNet({ t: "ready", ready: next })) return;
      net.ready = next;
      const me = net.roster.find((e) => e.seat === net.seat);
      if (me) me.ready = net.ready;
      saveSeat();
      renderResultNet();
      game.beep(net.ready ? 880 : 520, 0.09, "triangle", 0.06);
      return;
    }
    if (net.phase === "finished") {
      renderLobby();
      setScreen("lobby");
      if (amHost()) {
        if (!netConnected()) {
          lobbyStatus.textContent =
            "接続が切れています。再接続してから再戦してね。";
          return;
        }
        const nowMs = performance.now();
        if (nowMs - net.startSentAt < 2500) return;
        net.startSentAt = nowMs;
        // rematchでロビーに戻ったら自動で開始する（ワンクリック再戦）
        net.pendingAutoStart = true;
        sendNet({ t: "rematch" });
        lobbyStatus.textContent = "再戦の準備中…";
      } else {
        lobbyStatus.textContent = "ホストが再戦を始めるのを待っています…";
      }
    } else if (net.phase === "lobby") {
      renderLobby();
      setScreen("lobby");
      if (amHost() && netConnected()
          && performance.now() - net.startSentAt >= 2500) {
        net.startSentAt = performance.now();
        sendNet({ t: "start" });
      }
    }
    // 試合中（racing）は再スタートできない。席と試合はサーバーが保持する。
  } else startSolo();
}
$("result-home").addEventListener("click", () => {
  if (net.token) leaveRoom();
  else {
    game.toTitle(selectedBreed);
    setScreen("title");
  }
});
$("spectate-again").addEventListener("click", () => {
  spectateBar.style.display = "none";
  startRace();
});
$("spectate-result").addEventListener("click", () => {
  spectateBar.style.display = "none";
  game.showResultNow();
});
$("start").addEventListener("click", () => { game.unlockAudio(); game.sfx("button", { vol: 1, pitch: 1.15 }); startSolo(); });
// 設定: 音量・ミュート・振動・ゆれ低減。全部localStorageに保存して次回も維持
const muteBtn = $("mute");
muteBtn.style.display = "flex";
const settingsBtn = $("settings-btn");
const settingsPanel = $("settings-panel");
function applySettings() {
  game.setVolume(settingsState.volume);
  game.setMuted(settingsState.muted);
  game.vibrateEnabled = settingsState.vibrate;
  game.reducedMotion = effectiveReduce();
  document.documentElement.classList.toggle("reduce-motion", effectiveReduce());
  muteBtn.classList.toggle("off", settingsState.muted);
  muteBtn.setAttribute("aria-pressed", String(settingsState.muted));
  $("set-volume").value = String(Math.round(settingsState.volume * 100));
  $("set-volume-val").textContent = Math.round(settingsState.volume * 100) + "%";
  $("set-mute").checked = settingsState.muted;
  $("set-vibrate").checked = settingsState.vibrate;
  $("set-reduce").checked = effectiveReduce();
  $("set-reduce-note").textContent = settingsState.reduceMotion === null && reduceQuery?.matches
    ? "端末の「視差効果を減らす」設定に合わせて、ゆれと動きを抑えています。"
    : "";
}
function setMutedUI(m) {
  settingsState.muted = !!m;
  saveSettings();
  applySettings();
}
applySettings();
reduceQuery?.addEventListener?.("change", () => {
  if (settingsState.reduceMotion === null) applySettings();
});
muteBtn.addEventListener("click", () => {
  game.unlockAudio();
  setMutedUI(!settingsState.muted);
  if (!settingsState.muted) game.sfx("button", { vol: 1 });
});
if (!navigator.vibrate) $("set-vibrate-row").style.display = "none";
let lastFocus = null;
function openSettings() {
  lastFocus = document.activeElement;
  applySettings();
  game.pausedBySettings = true;
  const pauseNote = $("settings-pause-note");
  if (pauseNote) pauseNote.textContent =
    screen === "racing" && !net.token
      ? "ひとりで遊ぶ試合は、設定を開いている間ポーズしています。"
      : screen === "racing"
        ? "対戦中は試合が止まりません。手早く設定してね。"
        : "";
  settingsPanel.hidden = false;
  settingsBtn.setAttribute("aria-expanded", "true");
  $("settings-close").focus();
}
function closeSettings() {
  game.pausedBySettings = false;
  settingsPanel.hidden = true;
  settingsBtn.setAttribute("aria-expanded", "false");
  lastFocus?.focus?.();
}
settingsBtn.addEventListener("click", () => {
  game.unlockAudio();
  openSettings();
});
$("settings-close").addEventListener("click", closeSettings);
settingsPanel.addEventListener("pointerdown", (e) => {
  if (e.target === settingsPanel) closeSettings();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !settingsPanel.hidden) closeSettings();
});
$("set-volume").addEventListener("input", (e) => {
  settingsState.volume = Number(e.target.value) / 100;
  if (settingsState.volume > 0 && settingsState.muted) settingsState.muted = false;
  saveSettings();
  game.unlockAudio();
  applySettings();
});
$("set-volume").addEventListener("change", () => {
  if (!settingsState.muted) game.sfx("button", { vol: 1 });
});
$("set-mute").addEventListener("change", (e) => {
  game.unlockAudio();
  setMutedUI(e.target.checked);
  if (!settingsState.muted) game.sfx("button", { vol: 1 });
});
$("set-vibrate").addEventListener("change", (e) => {
  settingsState.vibrate = e.target.checked;
  saveSettings();
  applySettings();
  if (settingsState.vibrate) game.buzz(25);
});
$("set-reduce").addEventListener("change", (e) => {
  settingsState.reduceMotion = e.target.checked;
  saveSettings();
  applySettings();
});
let resetArmed = false, resetTimer = 0;
$("records-reset").addEventListener("click", (e) => {
  const btn = e.currentTarget;
  if (!resetArmed) {
    resetArmed = true;
    btn.classList.add("armed");
    btn.textContent = "本当に消す？もう一度押すと戦績が消えます";
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      resetArmed = false;
      btn.classList.remove("armed");
      btn.textContent = "戦績と初回ヒントをリセット";
    }, 4000);
    return;
  }
  window.clearTimeout(resetTimer);
  resetArmed = false;
  btn.classList.remove("armed");
  btn.textContent = "戦績と初回ヒントをリセット";
  records.matches = 0; records.wins = 0;
  records.bestOrder = null; records.bestTime = null;
  records.breedWins = {}; records.titles = {};
  onboard.goal = onboard.move = onboard.punch = onboard.tile = false;
  saveRecords(); saveOnboard();
  refreshStats();
  refreshBreedPickers();
  closeSettings();
});
refreshStats();
// 結果演出はタップでスキップ（ボタン操作は邪魔しない）
resultEl.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("button")) resultEl.classList.add("skip");
});
againBtn.addEventListener("click", () => game.sfx("button", { vol: 1, pitch: 1.3 }));
againBtn.addEventListener("click", startRace);
restartBtn.addEventListener("click", startRace);

document.addEventListener("contextmenu", (e) => e.preventDefault());
setScreen("title");
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () =>
    requestAnimationFrame(() => setTimeout(bootNekoten, 0)));
} else {
  setTimeout(bootNekoten, 0);
}

    