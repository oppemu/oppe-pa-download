const SHEET_SPREADSHEET_ID = '1uLeX1WF84RRZgBgpOAcYNFzBtvp2xMnLQnld879hrrc';
const SHEET_PA_REPORTS_GID = '385620093';
const SHEET_POSITIONS_GID = '481879025';
const SHEET_CACHE_STORAGE_KEY = 'mu_pa_report_v4::pa_reports_cache';
const POSITIONS_CACHE_STORAGE_KEY = 'mu_pa_report_v4::staff_positions_cache';

const EVALUATOR_NAME = 'นายมนัสชาย ประเดิมชัย';
const EVALUATOR_POSITION = 'หัวหน้างานภูมิทัศน์และสิ่งแวดล้อม';
const MAX_IMAGES_PER_PAGE = 6;

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม'
];

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.'
];

const FALLBACK_DEFAULT_ITEMS = [
  {
    id: 'fallback-1',
    type: 'topic',
    task: 'ภาระงานตามข้อตกลงการปฏิบัติงาน\n1. งานตามภาระงานหลัก',
    progress: 'เป้าหมาย\n',
    obstacle: '',
    includeSignature: true
  }
];

let appState = {
  assessee: 'ธีรพงษ์ การะเกตุ',
  monthValue: '2026-11',
  items: [],
  sheetRecords: [],
  staffPositions: {}
};

let popupActiveIndex = -1;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setSyncStatus(text) {
  const el = document.getElementById('sheet-sync-status');
  if (el) {
    el.textContent = text;
  }
}

function normalizeNameForMatch(name) {
  return String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isManaschaiAssessee(name) {
  const norm = normalizeNameForMatch(name)
    .replace(/^(นาย|นาง|นางสาว)\s+/i, '')
    .trim();
  return norm === normalizeNameForMatch('มนัสชาย ประเดิมชัย');
}

function getStaffDirectory() {
  const baseList =
    Array.isArray(window.PA_STAFF_DIRECTORY) && window.PA_STAFF_DIRECTORY.length > 0
      ? [...window.PA_STAFF_DIRECTORY]
      : ['ธีรพงษ์ การะเกตุ'];

  const positionNames = Object.keys(appState.staffPositions || {}).filter(Boolean);
  const sheetNames = Array.from(
    new Set(
      (appState.sheetRecords || [])
        .map((r) => String(r.personName || '').trim())
        .filter(Boolean)
    )
  );

  const merged = [...baseList];
  [...positionNames, ...sheetNames].forEach((name) => {
    if (!merged.some((existing) => normalizeNameForMatch(existing) === normalizeNameForMatch(name))) {
      merged.push(name);
    }
  });
  return merged;
}

function getPositionForPerson(personName) {
  const cleanName = String(personName ?? '').trim();
  if (!cleanName) return '';

  const globalMap =
    window.PA_STAFF_POSITIONS && typeof window.PA_STAFF_POSITIONS === 'object'
      ? window.PA_STAFF_POSITIONS
      : {};

  const combined = {
    ...globalMap,
    ...(appState.staffPositions || {})
  };

  if (combined[cleanName]) {
    return String(combined[cleanName]).trim();
  }

  const targetNorm = normalizeNameForMatch(cleanName);
  const matchedKey = Object.keys(combined).find(
    (k) => normalizeNameForMatch(k) === targetNorm
  );
  if (matchedKey) {
    return String(combined[matchedKey] || '').trim();
  }

  const profilePos = (window.PA_PROFILES || {})[cleanName]?.position || '';
  return String(profilePos).trim();
}

function extractTopicCodeFromItem(item) {
  const rawId = String(item?.id || '').toLowerCase();
  const taskText = String(item?.task || '');

  const lines = taskText.split('\n').map((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('-')) continue;
    const mainTopicMatch = line.match(/^(\d+\.\d+)\b/);
    if (mainTopicMatch) {
      return mainTopicMatch[1];
    }
  }

  const idMatch = rawId.match(/-(\d+(?:-\d+)+)(?:-cont)?$/);
  if (idMatch) {
    const parts = idMatch[1].split('-');
    return parts.slice(0, 2).join('.');
  }

  return '';
}

function normalizeTopicCodeString(rawCode) {
  const code = String(rawCode ?? '').trim();
  if (!code) return '';
  if (/^\d+\.\d+(?:\.\d+)?$/.test(code)) {
    const segs = code.split('.');
    return segs.length >= 2 ? `${segs[0]}.${segs[1]}` : code;
  }
  if (/^\d+$/.test(code)) {
    if (code === '3') return '3.1';
    if (code === '4') return '4.1';
    return code;
  }
  return code;
}

function isNonLandscapeOrOffTopicRecord(rec) {
  const text = `${rec?.topicCode || ''} ${rec?.taskDetail || ''}`.toLowerCase();
  return (
    text.includes('muve bus') ||
    text.includes('รถบัส') ||
    text.includes('ของหาย') ||
    text.includes('ของพบ') ||
    text.includes('แจ้งของหาย')
  );
}

function resolveManaschaiTopicCode(rec) {
  const detail = String(rec?.taskDetail || '').trim();
  const lower = detail.toLowerCase();
  const explicitMatch = detail.match(/\b([1-4]\.[1-7])(?:\.\d+)?\b/);
  const explicitCode = explicitMatch ? explicitMatch[1] : '';

  if (
    lower.includes('กิจกรรมส่วนกลาง') ||
    lower.includes('งานส่วนกลาง') ||
    lower.includes('ร่วมกิจกรรม') ||
    lower.includes('จิตอาสา') ||
    lower.includes('ปลูกต้นไม้ร่วม') ||
    lower.includes('เดิน-วิ่ง') ||
    lower.includes('วันสำคัญ') ||
    explicitCode === '4.1'
  ) {
    return '4.1';
  }

  if (
    lower.includes('กิจกรรมพิเศษ') ||
    lower.includes('อีเวนต์') ||
    lower.includes('event') ||
    lower.includes('เกษตรแฟร์') ||
    lower.includes('open house') ||
    lower.includes('รับปริญญา') ||
    lower.includes('พิธีพระราชทานปริญญาบัตร') ||
    lower.includes('งานพิเศษ') ||
    explicitCode === '3.1'
  ) {
    return '3.1';
  }

  if (
    lower.includes('outsource') ||
    lower.includes('out source') ||
    lower.includes('ผู้รับจ้าง') ||
    lower.includes('สนามหญ้า') ||
    lower.includes('ตัดหญ้า') ||
    lower.includes('รุกขกรรม') ||
    lower.includes('ตัดแต่งต้นไม้') ||
    lower.includes('ตัดแต่งกิ่ง') ||
    explicitCode === '2.6'
  ) {
    return '2.6';
  }

  if (
    lower.includes('เพาะชำ') ||
    lower.includes('mu garden') ||
    lower.includes('ไม้กระถาง') ||
    lower.includes('ไม้ดอก') ||
    lower.includes('ไม้ประดับ') ||
    lower.includes('สวนแนวตั้ง') ||
    lower.includes('พันธุ์ไม้') ||
    explicitCode === '2.5'
  ) {
    return '2.5';
  }

  if (
    lower.includes('ตกแต่งต้นไม้') ||
    lower.includes('จัดต้นไม้') ||
    lower.includes('ประดับต้นไม้') ||
    lower.includes('ดอกไม้พิธี') ||
    explicitCode === '2.3'
  ) {
    return '2.3';
  }

  if (
    lower.includes('จัดโต๊ะ') ||
    lower.includes('เก้าอี้') ||
    lower.includes('ยืม-คืน') ||
    lower.includes('ยืมคืน') ||
    lower.includes('ขนย้ายอุปกรณ์') ||
    lower.includes('บริการสถานที่') ||
    explicitCode === '2.2'
  ) {
    return '2.2';
  }

  if (
    lower.includes('waste bank') ||
    lower.includes('ธนาคารขยะออนไลน์') ||
    lower.includes('ระบบธนาคารขยะ') ||
    explicitCode === '1.2'
  ) {
    return '1.2';
  }

  if (
    lower.includes('ชีวมวล') ||
    lower.includes('เศษไม้') ||
    lower.includes('ใบไม้') ||
    lower.includes('บดย่อย') ||
    lower.includes('เศษอาหาร') ||
    explicitCode === '1.3'
  ) {
    return '1.3';
  }

  if (
    lower.includes('ปุ๋ยหมัก') ||
    lower.includes('ฮิวมัส') ||
    lower.includes('น้ำหมัก') ||
    lower.includes('em') ||
    lower.includes('ธนาคารขยะ') ||
    lower.includes('รีไซเคิล') ||
    explicitCode === '2.4'
  ) {
    return '2.4';
  }

  if (
    lower.includes('ชั่งน้ำหนัก') ||
    lower.includes('ขยะส่งออก') ||
    lower.includes('สิทธิ์ผู้ทิ้ง') ||
    lower.includes('คู่มือจุดพักขยะ') ||
    explicitCode === '1.4'
  ) {
    return '1.4';
  }

  if (
    lower.includes('จุดพักขยะ') ||
    lower.includes('ล้างจุดพักขยะ') ||
    lower.includes('เก็บขยะ') ||
    lower.includes('กวาดถนน') ||
    lower.includes('ขยะมูลฝอย') ||
    explicitCode === '2.7'
  ) {
    return '2.7';
  }

  if (
    lower.includes('คัดแยกขยะ') ||
    lower.includes('แยกขยะ') ||
    lower.includes('ยกระดับการคัดแยก') ||
    explicitCode === '1.1'
  ) {
    return '1.1';
  }

  if (
    lower.includes('oppe work data') ||
    lower.includes('ฐานข้อมูล') ||
    lower.includes('สถิติ') ||
    lower.includes('ระบบข้อมูล') ||
    lower.includes('แทรกกิ้ง') ||
    lower.includes('digital transformation') ||
    explicitCode === '1.5' ||
    explicitCode === '1.6'
  ) {
    return explicitCode || '1.5';
  }

  if (explicitCode) {
    return explicitCode;
  }

  return '2.1';
}

function extractTopicCodeFromSheetRecord(rec, assesseeName = '') {
  const topicCodeRaw = rec?.topicCode;
  const taskDetailRaw = rec?.taskDetail;

  if (normalizeNameForMatch(assesseeName) === normalizeNameForMatch('มนัสชาย ประเดิมชัย')) {
    return resolveManaschaiTopicCode(rec);
  }

  const normalized = normalizeTopicCodeString(topicCodeRaw);
  if (/^\d+\.\d+$/.test(normalized)) {
    return normalized;
  }

  const detail = String(taskDetailRaw ?? '').trim();
  const detailMatch = detail.match(/\b(\d+\.\d+)(?:\.\d+)?\b/);
  if (detailMatch) {
    return detailMatch[1];
  }
  return normalized;
}

function normalizeYearToGregorian(rawYear) {
  const yNum = parseInt(String(rawYear ?? '').trim(), 10);
  if (Number.isNaN(yNum)) return 2026;
  if (yNum < 100) {
    const fullBe = 2500 + yNum;
    return fullBe > 2400 ? fullBe - 543 : fullBe;
  }
  return yNum > 2400 ? yNum - 543 : yNum;
}

function parseDateStringToTimestamp(dateStr) {
  const raw = String(dateStr ?? '').trim();
  if (!raw) return Number.POSITIVE_INFINITY;

  const isoMatch = raw.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const y = normalizeYearToGregorian(isoMatch[1]);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    return new Date(y, m, d).getTime();
  }

  const dmyMatch = raw.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10) - 1;
    const y = normalizeYearToGregorian(dmyMatch[3]);
    return new Date(y, m, d).getTime();
  }

  const fullMonthIdx = THAI_MONTHS.findIndex((mName) => raw.includes(mName));
  if (fullMonthIdx !== -1) {
    const dayMatch = raw.match(/(?:วันที่\s*)?(\d{1,2})\s+(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)/);
    const d = dayMatch ? parseInt(dayMatch[1], 10) : 1;
    const yearMatch = raw.match(/(?:พ\.?\s*ศ\.?\s*)?(\d{4})/);
    const y = yearMatch ? normalizeYearToGregorian(yearMatch[1]) : 2026;
    return new Date(y, fullMonthIdx, d).getTime();
  }

  const shortMonthIdx = THAI_MONTH_SHORT.findIndex((mShort) => raw.includes(mShort));
  if (shortMonthIdx !== -1) {
    const shortName = THAI_MONTH_SHORT[shortMonthIdx].replace(/\./g, '\\.');
    const dayMatch = raw.match(new RegExp(`(?:วันที่\\s*)?(\\d{1,2})\\s*${shortName}`));
    const d = dayMatch ? parseInt(dayMatch[1], 10) : 1;
    const yearMatch = raw.match(new RegExp(`${shortName}\\s*\\.?\\s*(\\d{2,4})`));
    const y = yearMatch ? normalizeYearToGregorian(yearMatch[1]) : 2026;
    return new Date(y, shortMonthIdx, d).getTime();
  }

  return Number.POSITIVE_INFINITY;
}

function extractDateTimestampFromDetail(detailText) {
  const text = String(detailText ?? '').trim();
  if (!text) return Number.POSITIVE_INFINITY;

  const explicitDatePhrase = text.match(
    /วันที่\s*\d{1,2}(?:\s*(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s*(?:พ\.ศ\.|\.)?\s*\d{2,4}|[-/]\d{1,2}[-/]\d{2,4})/i
  );
  if (explicitDatePhrase) {
    const ts = parseDateStringToTimestamp(explicitDatePhrase[0]);
    if (Number.isFinite(ts)) return ts;
  }

  return parseDateStringToTimestamp(text);
}

function parseThaiOrIsoDateToYearMonth(dateStr) {
  const raw = String(dateStr ?? '').trim();
  if (!raw) return '';

  const isoMatch = raw.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const y = normalizeYearToGregorian(isoMatch[1]);
    const m = String(parseInt(isoMatch[2], 10)).padStart(2, '0');
    return `${y}-${m}`;
  }

  const dmyMatch = raw.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmyMatch) {
    const m = String(parseInt(dmyMatch[2], 10)).padStart(2, '0');
    const y = normalizeYearToGregorian(dmyMatch[3]);
    return `${y}-${m}`;
  }

  const monthIdx = THAI_MONTHS.findIndex((mName) => raw.includes(mName));
  if (monthIdx !== -1) {
    const yearMatch = raw.match(/(?:พ\.?\s*ศ\.?\s*)?(\d{4})/);
    if (yearMatch) {
      const gregorianYear = normalizeYearToGregorian(yearMatch[1]);
      const mStr = String(monthIdx + 1).padStart(2, '0');
      return `${gregorianYear}-${mStr}`;
    }
  }

  return '';
}

function extractDriveFileId(urlOrId) {
  const val = String(urlOrId ?? '').trim();
  if (!val) return '';

  const idParam = val.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParam) return idParam[1];

  const pathMatch = val.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch) return pathMatch[1];

  const ucMatch = val.match(/id=([a-zA-Z0-9_-]{10,})/);
  if (ucMatch) return ucMatch[1];

  if (/^[a-zA-Z0-9_-]{20,}$/.test(val)) {
    return val;
  }

  return '';
}

function getEvidenceDedupeKey(rawEvidence) {
  const val = String(rawEvidence ?? '').trim();
  if (!val) return '';

  const driveId = extractDriveFileId(val);
  if (driveId) {
    return `drive:${driveId}`;
  }

  return `raw:${val.toLowerCase()}`;
}

function buildDirectImageUrl(rawEvidence) {
  const val = String(rawEvidence ?? '').trim();
  if (!val) return '';

  const driveId = extractDriveFileId(val);
  if (driveId) {
    return `https://lh3.googleusercontent.com/d/${driveId}=w1000`;
  }

  if (/^https?:\/\//i.test(val) && /\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(val)) {
    return val;
  }

  return '';
}

function normalizeTextKey(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanDescriptionOnly(rec) {
  let text = String(rec?.taskDetail ?? '').trim();
  text = text.replace(/^\s*\[?\d+(?:\.\d+)*\]?\s*[-–—:.\s]*/g, '').trim();
  text = text.replace(/(\r?\n)+/g, ' ').replace(/\s+/g, ' ').trim();
  text = text.replace(/^[-–—•·]\s*/, '').trim();

  const reporter = String(rec?.personName ?? '').trim();
  if (reporter) {
    const firstName = reporter.split(/\s+/)[0];
    if (firstName && text.startsWith(`${firstName} `)) {
      text = text.slice(firstName.length).trim();
    }
  }

  return text;
}

function formatCleanDate(rawDate) {
  return String(rawDate ?? '')
    .replace(/:\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function dedupeLogsForItem(logs) {
  if (!Array.isArray(logs)) return [];
  const seen = new Set();
  const uniqueLogs = [];

  logs.forEach((rec, orderIdx) => {
    const desc = cleanDescriptionOnly(rec);
    const dateVal = formatCleanDate(rec.workDate || rec.timestamp);
    if (!desc && !String(rec?.evidence ?? '').trim()) return;

    const key = [
      normalizeTextKey(dateVal),
      normalizeTextKey(desc)
    ].join('|');

    if (seen.has(key)) return;
    seen.add(key);

    const detailDateTs = extractDateTimestampFromDetail(desc);
    const recordDateTs = parseDateStringToTimestamp(dateVal);
    const sortTime = Number.isFinite(detailDateTs) ? detailDateTs : recordDateTs;

    uniqueLogs.push({
      ...rec,
      cleanDate: dateVal,
      cleanDetail: desc,
      sortTime,
      _orderIdx: orderIdx
    });
  });

  uniqueLogs.sort((a, b) => {
    const aTime = Number.isFinite(a.sortTime) ? a.sortTime : Number.POSITIVE_INFINITY;
    const bTime = Number.isFinite(b.sortTime) ? b.sortTime : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) {
      return aTime - bTime;
    }
    return a._orderIdx - b._orderIdx;
  });

  return uniqueLogs;
}

function extractMediaFromLogs(logs) {
  const seenEvidenceKeys = new Set();
  const uniqueImages = [];
  const uniqueLinks = [];

  (Array.isArray(logs) ? logs : []).forEach((rec) => {
    const descText = rec.cleanDetail ?? cleanDescriptionOnly(rec);
    const rawEvidence = String(rec.evidence ?? '').trim();
    const dedupeKey = getEvidenceDedupeKey(rawEvidence);

    if (dedupeKey && !seenEvidenceKeys.has(dedupeKey)) {
      seenEvidenceKeys.add(dedupeKey);
      const imgUrl = buildDirectImageUrl(rawEvidence);
      if (imgUrl) {
        uniqueImages.push({
          url: imgUrl,
          alt: descText
        });
      } else if (/^https?:\/\//i.test(rawEvidence)) {
        uniqueLinks.push(rawEvidence);
      }
    }
  });

  return { uniqueImages, uniqueLinks };
}

function getMatchingSheetRecords(personName, monthValue) {
  const targetName = normalizeNameForMatch(personName);
  const targetMonth = String(monthValue ?? '').trim();
  if (!targetName || !Array.isArray(appState.sheetRecords)) return [];

  const isManaschai = targetName === normalizeNameForMatch('มนัสชาย ประเดิมชัย');

  const matchesMonth = (rec) => {
    if (!targetMonth) return true;
    const recYm =
      parseThaiOrIsoDateToYearMonth(rec.workDate) ||
      parseThaiOrIsoDateToYearMonth(rec.timestamp);
    return !recYm || recYm === targetMonth;
  };

  if (isManaschai) {
    const teamInMonth = appState.sheetRecords.filter(
      (rec) => matchesMonth(rec) && !isNonLandscapeOrOffTopicRecord(rec)
    );
    if (teamInMonth.length > 0) {
      return teamInMonth;
    }
    return appState.sheetRecords.filter((rec) => !isNonLandscapeOrOffTopicRecord(rec));
  }

  const byPersonAndMonth = appState.sheetRecords.filter((rec) => {
    const recName = normalizeNameForMatch(rec.personName);
    if (recName !== targetName) return false;
    return matchesMonth(rec);
  });

  if (byPersonAndMonth.length === 0) {
    return appState.sheetRecords.filter(
      (rec) => normalizeNameForMatch(rec.personName) === targetName
    );
  }

  return byPersonAndMonth;
}

function buildItemsForPerson(personName) {
  const catalog = window.PA_CATALOG || {};
  const profiles = window.PA_PROFILES || {};
  const profile = profiles[personName];

  const items = [];

  if (profile && Array.isArray(profile.catalogIds)) {
    profile.catalogIds.forEach((catId) => {
      const base = catalog[catId];
      if (base) {
        items.push({
          ...base,
          id: `${personName}__${base.id}`,
          isSupervisorEvidenceMode: Boolean(profile.isSupervisorEvidenceMode)
        });
      }
    });
  }

  if (profile && Array.isArray(profile.customItems)) {
    profile.customItems.forEach((custom) => {
      items.push({
        ...custom,
        id: `${personName}__${custom.id}`,
        isSupervisorEvidenceMode: Boolean(profile.isSupervisorEvidenceMode)
      });
    });
  }

  if (items.length === 0) {
    return JSON.parse(JSON.stringify(FALLBACK_DEFAULT_ITEMS));
  }

  items.forEach((item, idx) => {
    item.includeSignature = idx === items.length - 1;
  });

  return items;
}

function mergeSheetDataIntoItems(baseItems, personName, monthValue) {
  const records = getMatchingSheetRecords(personName, monthValue);
  const profile = (window.PA_PROFILES || {})[personName] || {};
  const isSupervisorEvidenceMode = Boolean(profile.isSupervisorEvidenceMode);

  const cloned = baseItems.map((it) => ({
    ...it,
    sheetLogs: [],
    isSupervisorEvidenceMode: Boolean(it.isSupervisorEvidenceMode || isSupervisorEvidenceMode)
  }));

  if (!records || records.length === 0) {
    return cloned;
  }

  const extraByCode = new Map();

  records.forEach((rec) => {
    const recCode = extractTopicCodeFromSheetRecord(rec, personName);
    let targetItem = cloned.find((it) => extractTopicCodeFromItem(it) === recCode);

    if (!targetItem && recCode) {
      targetItem = cloned.find((it) => extractTopicCodeFromItem(it).startsWith(`${recCode}.`));
    }

    if (!targetItem && isSupervisorEvidenceMode) {
      targetItem = cloned.find((it) => extractTopicCodeFromItem(it) === '2.1');
    }

    if (targetItem) {
      targetItem.sheetLogs.push(rec);
    } else {
      const keyCode = recCode || 'other';
      if (!extraByCode.has(keyCode)) {
        extraByCode.set(keyCode, []);
      }
      extraByCode.get(keyCode).push(rec);
    }
  });

  cloned.forEach((it) => {
    it.sheetLogs = dedupeLogsForItem(it.sheetLogs);
  });

  if (extraByCode.size > 0) {
    cloned.forEach((it) => {
      it.includeSignature = false;
    });

    extraByCode.forEach((recs, codeKey) => {
      const uniqueRecs = dedupeLogsForItem(recs);
      const firstDetail = uniqueRecs[0]?.cleanDetail || uniqueRecs[0]?.taskDetail || 'งานตามที่บันทึกในระบบ';
      cloned.push({
        id: `${personName}__sheet-extra-${codeKey}`,
        type: 'topic',
        task: `ภาระงานตามข้อตกลงการปฏิบัติงาน\nงานที่บันทึกเพิ่มเติมจากชีท\n${firstDetail}`,
        progress: '',
        obstacle: '',
        sheetLogs: uniqueRecs,
        isSupervisorEvidenceMode,
        includeSignature: false
      });
    });

    if (cloned.length > 0) {
      cloned[cloned.length - 1].includeSignature = true;
    }
  }

  return cloned;
}

function getStorageKey(assessee, monthValue) {
  const safePerson = (assessee || 'default').trim() || 'default';
  const safeMonth = (monthValue || '2026-11').trim() || '2026-11';
  return `mu_pa_report_v4::${safePerson}::${safeMonth}`;
}

function persistState() {
  try {
    const profile = (window.PA_PROFILES || {})[appState.assessee] || {};
    const key = getStorageKey(appState.assessee, appState.monthValue);
    if (!profile.forceProfileOverride) {
      const serializableItems = (appState.items || []).map(
        ({ sheetLogs, isSupervisorEvidenceMode, progressHtml, ...rest }) => rest
      );
      localStorage.setItem(key, JSON.stringify(serializableItems));
    } else {
      localStorage.removeItem(key);
    }
    localStorage.setItem(
      'mu_pa_report_v4::last_meta',
      JSON.stringify({
        assessee: appState.assessee,
        monthValue: appState.monthValue
      })
    );
  } catch (_err) {
    // ข้ามหากเบราว์เซอร์ไม่อนุญาตให้เข้าถึง localStorage
  }
}

function loadItemsForCurrentSelection() {
  let baseItems = buildItemsForPerson(appState.assessee);
  const profile = (window.PA_PROFILES || {})[appState.assessee] || {};
  const key = getStorageKey(appState.assessee, appState.monthValue);

  try {
    if (profile.forceProfileOverride) {
      localStorage.removeItem(key);
    } else {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          baseItems = parsed;
        }
      }
    }
  } catch (_err) {
    // ใช้ข้อมูลตั้งต้นแทนหากอ่าน localStorage ไม่ได้
  }
  appState.items = mergeSheetDataIntoItems(baseItems, appState.assessee, appState.monthValue);
}

function restoreLastSelection() {
  try {
    const rawMeta = localStorage.getItem('mu_pa_report_v4::last_meta');
    if (rawMeta) {
      const meta = JSON.parse(rawMeta);
      if (meta && typeof meta === 'object') {
        if (typeof meta.assessee === 'string' && meta.assessee.trim()) {
          appState.assessee = meta.assessee.trim();
        }
        if (typeof meta.monthValue === 'string' && meta.monthValue) {
          appState.monthValue = meta.monthValue;
        }
      }
    }

    const cachedSheet = localStorage.getItem(SHEET_CACHE_STORAGE_KEY);
    if (cachedSheet) {
      const parsedSheet = JSON.parse(cachedSheet);
      if (Array.isArray(parsedSheet) && parsedSheet.length > 0) {
        appState.sheetRecords = parsedSheet;
      }
    }

    const cachedPositions = localStorage.getItem(POSITIONS_CACHE_STORAGE_KEY);
    if (cachedPositions) {
      const parsedPos = JSON.parse(cachedPositions);
      if (parsedPos && typeof parsedPos === 'object') {
        appState.staffPositions = parsedPos;
      }
    }
  } catch (_err) {
    // ใช้ค่าเริ่มต้น
  }
  loadItemsForCurrentSelection();
}

function parseSheetRows(rowsMatrix) {
  if (!Array.isArray(rowsMatrix) || rowsMatrix.length === 0) return [];

  let startIdx = 0;
  const firstRowJoined = (rowsMatrix[0] || []).join(' ');
  if (
    firstRowJoined.includes('รหัสหัวข้อ') ||
    firstRowJoined.includes('รายละเอียดงาน') ||
    firstRowJoined.includes('ชื่อ-นามสกุล')
  ) {
    startIdx = 1;
  }

  const parsed = [];
  for (let i = startIdx; i < rowsMatrix.length; i++) {
    const row = rowsMatrix[i] || [];
    const timestamp = String(row[0] ?? '').trim();
    const workDate = String(row[1] ?? '').trim();
    const topicCode = String(row[2] ?? '').trim();
    const taskDetail = String(row[3] ?? '').trim();
    const evidence = String(row[4] ?? '').trim();
    const personName = String(row[5] ?? '').trim();

    if (!personName && !taskDetail && !topicCode) continue;

    parsed.push({
      timestamp,
      workDate,
      topicCode,
      taskDetail,
      evidence,
      personName
    });
  }
  return parsed;
}

function extractPositionsMapFromMatrix(matrix, headers = []) {
  if (!Array.isArray(matrix) || matrix.length === 0) return {};

  const hasHeaders = Array.isArray(headers) && headers.some(Boolean);
  let nameIdx = hasHeaders
    ? headers.findIndex((h) => h.includes('ชื่อ') || h.includes('ผู้รับการประเมิน'))
    : -1;
  let posIdx = hasHeaders
    ? headers.findIndex((h) => h.includes('ตำแหน่ง'))
    : -1;

  let startIdx = 0;
  if (nameIdx === -1 || posIdx === -1) {
    for (let i = 0; i < Math.min(matrix.length, 3); i++) {
      const r = matrix[i] || [];
      const nCol = r.findIndex((c) => String(c).includes('ชื่อ') || String(c).includes('ผู้รับการประเมิน'));
      const pCol = r.findIndex((c) => String(c).includes('ตำแหน่ง'));
      if (nCol !== -1 && pCol !== -1) {
        nameIdx = nCol;
        posIdx = pCol;
        startIdx = i + 1;
        break;
      }
    }
  } else {
    const firstJoined = (matrix[0] || []).join(' ');
    if (firstJoined.includes('ชื่อ') || firstJoined.includes('ตำแหน่ง')) {
      startIdx = 1;
    }
  }

  if (nameIdx === -1) nameIdx = 0;
  if (posIdx === -1) posIdx = 1;

  const map = {};
  for (let i = startIdx; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const rawName = String(row[nameIdx] ?? '').replace(/^\d+\.\s*/, '').trim();
    const rawPos = String(row[posIdx] ?? '').trim();
    if (!rawName || !rawPos) continue;
    if (rawName.includes('ชื่อ') && rawPos.includes('ตำแหน่ง')) continue;
    map[rawName] = rawPos;
  }
  return map;
}

function parseGvizPositionsText(rawText) {
  const text = String(rawText ?? '').trim();
  const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
  if (!match) return null;

  const json = JSON.parse(match[1]);
  const cols = json?.table?.cols || [];
  const rows = json?.table?.rows || [];
  const headers = cols.map((c) => String(c.label || '').trim());

  const matrix = rows.map((r) => {
    const cells = r.c || [];
    return cells.map((cell) => {
      if (!cell) return '';
      return cell.f !== undefined && cell.f !== null ? String(cell.f) : String(cell.v ?? '');
    });
  });

  return extractPositionsMapFromMatrix(matrix, headers);
}

function parseGvizResponseText(rawText) {
  const text = String(rawText ?? '').trim();
  const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
  if (!match) return null;

  const json = JSON.parse(match[1]);
  const cols = json?.table?.cols || [];
  const rows = json?.table?.rows || [];

  const headers = cols.map((c) => String(c.label || '').trim());
  const hasExplicitHeaders = headers.some(Boolean);

  const findColIdx = (candidates, fallbackIdx) => {
    if (!hasExplicitHeaders) return fallbackIdx;
    const found = headers.findIndex((h) => candidates.some((cand) => h.includes(cand)));
    return found !== -1 ? found : fallbackIdx;
  };

  const idxTimestamp = findColIdx(['วันเวลาบันทึก'], 0);
  const idxWorkDate = findColIdx(['วันที่ปฏิบัติงาน'], 1);
  const idxTopicCode = findColIdx(['รหัสหัวข้อ'], 2);
  const idxTaskDetail = findColIdx(['รายละเอียดงาน'], 3);
  const idxEvidence = findColIdx(['รหัสไฟล์ภาพหลักฐาน', 'รูปภาพ', 'หลักฐาน'], 4);
  const idxPersonName = findColIdx(['ชื่อ-นามสกุล', 'ชื่อผู้รับการประเมิน', 'ชื่อ'], 5);

  const matrix = rows.map((r) => {
    const cells = r.c || [];
    const readCell = (idx) => {
      const cell = cells[idx];
      if (!cell) return '';
      return cell.f !== undefined && cell.f !== null ? String(cell.f) : String(cell.v ?? '');
    };
    return [
      readCell(idxTimestamp),
      readCell(idxWorkDate),
      readCell(idxTopicCode),
      readCell(idxTaskDetail),
      readCell(idxEvidence),
      readCell(idxPersonName)
    ];
  });

  return parseSheetRows(matrix);
}

function parseCsvMatrix(csvText) {
  const rows = [];
  let currentRow = [];
  let currentVal = '';
  let inQuotes = false;

  const str = String(csvText ?? '');
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const next = str[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentVal += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentVal += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentVal);
      currentVal = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentVal);
      rows.push(currentRow);
      currentRow = [];
      currentVal = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentVal);
      rows.push(currentRow);
      currentRow = [];
      currentVal = '';
    } else {
      currentVal += ch;
    }
  }
  if (currentVal.length > 0 || currentRow.length > 0) {
    currentRow.push(currentVal);
    rows.push(currentRow);
  }
  return rows;
}

function parseCsvText(csvText) {
  return parseSheetRows(parseCsvMatrix(csvText));
}

async function fetchStaffPositionsFromSheet() {
  const gvizPosUrl = `https://docs.google.com/spreadsheets/d/${SHEET_SPREADSHEET_ID}/gviz/tq?tqx=out:json&gid=${SHEET_POSITIONS_GID}`;
  const csvPosUrl = `https://docs.google.com/spreadsheets/d/${SHEET_SPREADSHEET_ID}/export?format=csv&gid=${SHEET_POSITIONS_GID}`;

  try {
    const res = await fetch(gvizPosUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const txt = await res.text();
    const map = parseGvizPositionsText(txt);
    if (map && Object.keys(map).length > 0) {
      appState.staffPositions = map;
      try {
        localStorage.setItem(POSITIONS_CACHE_STORAGE_KEY, JSON.stringify(map));
      } catch (_err) {
        // ข้ามหากบันทึกแคชไม่ได้
      }
      return map;
    }
  } catch (_err) {
    // ลองสำรองผ่าน CSV
  }

  try {
    const res = await fetch(csvPosUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const txt = await res.text();
    const matrix = parseCsvMatrix(txt);
    const map = extractPositionsMapFromMatrix(matrix);
    if (map && Object.keys(map).length > 0) {
      appState.staffPositions = map;
      try {
        localStorage.setItem(POSITIONS_CACHE_STORAGE_KEY, JSON.stringify(map));
      } catch (_err) {
        // ข้ามหากบันทึกแคชไม่ได้
      }
      return map;
    }
  } catch (_err) {
    // ใช้ค่าที่มีอยู่
  }

  return appState.staffPositions || {};
}

async function fetchPaReportsFromGoogleSheet(isManualTrigger = false) {
  const btnLabel = document.getElementById('btn-sync-label');
  if (btnLabel) btnLabel.textContent = 'กำลังดึงข้อมูล...';
  setSyncStatus('กำลังดึงข้อมูลจากชีท PA_Reports และรายชื่อตำแหน่ง...');

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${SHEET_SPREADSHEET_ID}/gviz/tq?tqx=out:json&gid=${SHEET_PA_REPORTS_GID}`;
  const csvUrl = `https://docs.google.com/spreadsheets/d/${SHEET_SPREADSHEET_ID}/export?format=csv&gid=${SHEET_PA_REPORTS_GID}`;

  await fetchStaffPositionsFromSheet();

  try {
    const gvizRes = await fetch(gvizUrl, { cache: 'no-store' });
    if (!gvizRes.ok) throw new Error(`HTTP ${gvizRes.status}`);
    const gvizText = await gvizRes.text();
    const records = parseGvizResponseText(gvizText);
    if (!records || records.length === 0) {
      throw new Error('ไม่พบข้อมูลในแท็บ PA_Reports');
    }

    appState.sheetRecords = records;
    try {
      localStorage.setItem(SHEET_CACHE_STORAGE_KEY, JSON.stringify(records));
    } catch (_err) {
      // ข้ามหากบันทึกแคชไม่ได้
    }

    loadItemsForCurrentSelection();
    renderAllPages(true);
    setSyncStatus(
      `ดึงข้อมูลจากชีท PA_Reports สำเร็จ (${records.length} รายการ) • จับคู่รายงาน รูปหลักฐาน และตำแหน่งอัตโนมัติ`
    );
  } catch (_gvizErr) {
    try {
      const csvRes = await fetch(csvUrl, { cache: 'no-store' });
      if (!csvRes.ok) throw new Error(`HTTP ${csvRes.status}`);
      const csvText = await csvRes.text();
      const records = parseCsvText(csvText);
      if (!records || records.length === 0) {
        throw new Error('ไม่พบข้อมูล CSV');
      }

      appState.sheetRecords = records;
      try {
        localStorage.setItem(SHEET_CACHE_STORAGE_KEY, JSON.stringify(records));
      } catch (_err) {
        // ข้ามหากบันทึกแคชไม่ได้
      }

      loadItemsForCurrentSelection();
      renderAllPages(true);
      setSyncStatus(
        `ดึงข้อมูลจากชีท PA_Reports สำเร็จ (${records.length} รายการ) • จับคู่รายงาน รูปหลักฐาน และตำแหน่งอัตโนมัติ`
      );
    } catch (_csvErr) {
      loadItemsForCurrentSelection();
      renderAllPages(true);
      if (appState.sheetRecords.length > 0) {
        setSyncStatus(
          `ใช้ข้อมูลแคชล่าสุดจากชีท PA_Reports (${appState.sheetRecords.length} รายการ) — หากต้องการอัปเดตสดโปรดเปิดผ่านเว็บเซิร์ฟเวอร์และตั้งค่าแชร์ชีทให้ดูได้`
        );
      } else if (isManualTrigger) {
        setSyncStatus(
          'ไม่สามารถดึงข้อมูลจากชีท PA_Reports โดยตรงได้ (ตรวจสอบการตั้งค่า Share ชีทเป็น Anyone with the link / Viewer หรือเปิดผ่านเซิร์ฟเวอร์)'
        );
      } else {
        setSyncStatus(
          'ชีท PA_Reports: ยังไม่ได้รับข้อมูลอัตโนมัติ (ตรวจสอบสิทธิ์การเข้าถึงชีทหรือกดปุ่ม "ดึงข้อมูลจากชีท")'
        );
      }
    }
  } finally {
    if (btnLabel) btnLabel.textContent = 'ดึงข้อมูลจากชีท';
  }
}

function formatThaiMonthYear(yyyyMm) {
  if (!yyyyMm || !/^\d{4}-\d{2}$/.test(yyyyMm)) {
    return 'พฤศจิกายน พ.ศ. 2569';
  }
  const [yearStr, monthStr] = yyyyMm.split('-');
  const monthIndex = Math.min(Math.max(parseInt(monthStr, 10) - 1, 0), 11);
  const buddhistYear = parseInt(yearStr, 10) + 543;
  return `${THAI_MONTHS[monthIndex]} พ.ศ. ${buddhistYear}`;
}

function formatSignatureDateThai(yyyyMm) {
  const now = new Date();
  if (!yyyyMm || !/^\d{4}-\d{2}$/.test(yyyyMm)) {
    return `${now.getDate()} ${THAI_MONTHS[now.getMonth()]} พ.ศ. ${now.getFullYear() + 543}`;
  }
  const [yearStr, monthStr] = yyyyMm.split('-');
  const yearNum = parseInt(yearStr, 10);
  const monthIdx = Math.min(Math.max(parseInt(monthStr, 10) - 1, 0), 11);
  const buddhistYear = yearNum + 543;
  const lastDayOfMonth = new Date(yearNum, monthIdx + 1, 0).getDate();
  return `${lastDayOfMonth} ${THAI_MONTHS[monthIdx]} พ.ศ. ${buddhistYear}`;
}

function buildMahidolEmblemSVG() {
  const logoSrc = encodeURI('โลโก้มหิดล.png');
  return `
    <div class="w-full flex justify-center items-center mb-1">
      <img
        src="${logoSrc}"
        alt="ตราสัญลักษณ์มหาวิทยาลัยมหิดล"
        class="mahidol-logo-img"
      />
    </div>
  `;
}

function buildSheet1HeaderHTML(assesseeName, thaiMonthText) {
  const safeAssessee = escapeHtml(assesseeName || 'ธีรพงษ์ การะเกตุ');
  const safeMonth = escapeHtml(thaiMonthText || 'พฤศจิกายน พ.ศ. 2569');
  const roleTitle = (window.PA_PROFILES || {})[assesseeName]?.roleTitle || '';
  const roleLine = roleTitle
    ? `<div class="text-black leading-snug">${escapeHtml(roleTitle)}</div>`
    : '';

  return `
    <header class="text-center mb-2.5 shrink-0">
      ${buildMahidolEmblemSVG()}
      <h1 class="font-heading font-bold text-black leading-snug">
        รายงานความก้าวหน้าการปฏิบัติงาน
      </h1>
      <div class="font-semibold text-black leading-snug">
        ประจำเดือน ${safeMonth}
      </div>
      <div class="text-black leading-snug">
        ชื่อผู้รับการประเมิน: <span class="font-semibold">${safeAssessee}</span>
      </div>
      ${roleLine}
    </header>
  `;
}

function buildSignatureBlockHTML(assesseeName) {
  const cleanName = String(assesseeName || 'ธีรพงษ์ การะเกตุ').trim();
  const safeAssessee = escapeHtml(cleanName);
  const personPosition = getPositionForPerson(cleanName);
  const safePositionLine = personPosition
    ? `<div>ตำแหน่ง ${escapeHtml(personPosition)}</div>`
    : `<div>ตำแหน่ง .......................................................</div>`;
  const dateText = escapeHtml(formatSignatureDateThai(appState.monthValue));
  const hideRightColumn = isManaschaiAssessee(cleanName);

  const leftBlockHtml = `
    <div class="pt-1">
      <div>ลงชื่อ ${safeAssessee} ผู้รับการประเมิน</div>
      <div>( ${safeAssessee} )</div>
      ${safePositionLine}
      <div>วันที่ ${dateText}</div>
    </div>
  `;

  const rightBlockHtml = hideRightColumn
    ? ''
    : `
      <div class="pt-1">
        <div>ลงชื่อ ${escapeHtml(EVALUATOR_NAME)} ผู้ประเมิน</div>
        <div>( ${escapeHtml(EVALUATOR_NAME)} )</div>
        <div>ตำแหน่ง ${escapeHtml(EVALUATOR_POSITION)}</div>
        <div>วันที่ ${dateText}</div>
      </div>
    `;

  const gridColsClass = hideRightColumn
    ? 'grid-cols-1'
    : 'grid-cols-1 sm:grid-cols-2';

  return `
    <div class="signature-box shrink-0">
      <div class="grid ${gridColsClass} gap-6 text-center text-black leading-snug">
        ${leftBlockHtml}
        ${rightBlockHtml}
      </div>
    </div>
  `;
}

function buildLogEntryHTML(rec, indexNumber) {
  const dateLabel = rec.cleanDate ?? formatCleanDate(rec.workDate || rec.timestamp);
  const descText = escapeHtml(rec.cleanDetail ?? cleanDescriptionOnly(rec));
  if (!descText) return '';
  const datePart = dateLabel ? `${escapeHtml(dateLabel)} ` : '';
  return `<div class="sheet-log-entry"><span class="sheet-log-index">${indexNumber}.</span> ${datePart}${descText}</div>`;
}

function buildImagesGridHTML(images) {
  if (!Array.isArray(images) || images.length === 0) return '';
  return `
    <div class="sheet-evidence-grid" contenteditable="false">
      ${images
        .map(
          (img) => `
            <div class="sheet-evidence-item">
              <img
                src="${escapeHtml(img.url)}"
                alt="${escapeHtml(img.alt)}"
                class="sheet-evidence-img"
                loading="lazy"
              />
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

function buildLinksHTML(links) {
  if (!Array.isArray(links) || links.length === 0) return '';
  return `
    <div class="mt-1" contenteditable="false">
      ${links
        .map(
          (url) => `
            <div>
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="sheet-log-link">
                ${escapeHtml(url)}
              </a>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

function buildProgressCellHTML(item) {
  const logs = dedupeLogsForItem(Array.isArray(item.sheetLogs) ? item.sheetLogs : []);
  const hasLogs = logs.length > 0;
  const fallbackText = hasLogs ? '' : escapeHtml(item.progress || '');

  if (!hasLogs) {
    return `
      <div
        class="editable-cell"
        contenteditable="true"
        data-item-id="${escapeHtml(item.id)}"
        data-field="progress"
      >${fallbackText}</div>
    `;
  }

  let rowIndex = 0;
  const logEntriesHtml = logs
    .map((rec) => {
      const descText = rec.cleanDetail ?? cleanDescriptionOnly(rec);
      if (!descText) return '';
      rowIndex += 1;
      return buildLogEntryHTML(rec, rowIndex);
    })
    .join('');

  const { uniqueImages, uniqueLinks } = extractMediaFromLogs(logs);
  const imagesGridHtml = buildImagesGridHTML(uniqueImages.slice(0, MAX_IMAGES_PER_PAGE));
  const linksHtml = buildLinksHTML(uniqueLinks);

  return `
    <div
      class="editable-cell"
      contenteditable="true"
      data-item-id="${escapeHtml(item.id)}"
      data-field="progress"
    ><div class="sheet-log-list" contenteditable="false">${logEntriesHtml}${imagesGridHtml}${linksHtml}</div></div>
  `;
}

function buildTableHTML(rowsForPage) {
  const bodyRows = rowsForPage
    .map((item) => {
      const hasCustomProgressHtml = typeof item.progressHtml === 'string' && item.progressHtml.length > 0;
      const progressContent = hasCustomProgressHtml
        ? `
          <div
            class="editable-cell"
            contenteditable="true"
            data-item-id="${escapeHtml(item.id)}"
            data-field="progress"
          >${item.progressHtml}</div>
        `
        : buildProgressCellHTML(item);

      return `
        <tr class="h-full">
          <td class="h-full">
            <div
              class="editable-cell"
              contenteditable="true"
              data-item-id="${escapeHtml(item.id)}"
              data-field="task"
            >${escapeHtml(item.task)}</div>
          </td>
          <td class="h-full">
            ${progressContent}
          </td>
          <td class="h-full">
            <div
              class="editable-cell"
              contenteditable="true"
              data-item-id="${escapeHtml(item.id)}"
              data-field="obstacle"
            >${escapeHtml(item.obstacle)}</div>
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="sheet-table-wrap">
      <table class="pa-grid-table">
        <colgroup>
          <col style="width: 28%;" />
          <col style="width: 55%;" />
          <col style="width: 17%;" />
        </colgroup>
        <thead>
          <tr>
            <th>ภาระงานตามข้อตกลงการปฏิบัติงาน</th>
            <th>รายงานความก้าวหน้าการปฏิบัติงานตามตัวชี้วัดเป้าหมายความสำเร็จของภาระงาน</th>
            <th>ปัญหา/อุปสรรค</th>
          </tr>
        </thead>
        <tbody>
          ${bodyRows}
        </tbody>
      </table>
    </div>
  `;
}

function groupItemsByTopic(items) {
  return items.map((item) => [item]);
}

function splitItemIntoFittedPages(item, maxHeightPx, measureBox, theadHeight) {
  const logs = dedupeLogsForItem(Array.isArray(item.sheetLogs) ? item.sheetLogs : []);
  const { uniqueImages, uniqueLinks } = extractMediaFromLogs(logs);

  const chunks = [];
  let currentEntries = [];
  let currentImages = [];
  let currentLinks = [];
  let numberedCount = 0;

  const buildChunkProgressHtml = (entriesArr, imgsArr, linksArr) => {
    const entriesPart = entriesArr.join('');
    const imgsPart = buildImagesGridHTML(imgsArr);
    const linksPart = buildLinksHTML(linksArr);
    if (!entriesPart && !imgsPart && !linksPart) {
      return escapeHtml(item.progress || '');
    }
    return `<div class="sheet-log-list" contenteditable="false">${entriesPart}${imgsPart}${linksPart}</div>`;
  };

  const measureChunkRowHeight = (entriesArr, imgsArr, linksArr) => {
    const candidate = {
      ...item,
      progressHtml: buildChunkProgressHtml(entriesArr, imgsArr, linksArr)
    };
    measureBox.innerHTML = buildTableHTML([candidate]);
    const tr = measureBox.querySelector('tbody tr');
    return tr ? tr.getBoundingClientRect().height + theadHeight : 80;
  };

  const flushChunk = (isFinalChunk) => {
    chunks.push({
      ...item,
      id: chunks.length === 0 ? item.id : `${item.id}-page-${chunks.length + 1}`,
      progressHtml: buildChunkProgressHtml(currentEntries, currentImages, currentLinks),
      includeSignature: isFinalChunk ? Boolean(item.includeSignature) : false
    });
    currentEntries = [];
    currentImages = [];
    currentLinks = [];
  };

  if (logs.length === 0) {
    measureBox.innerHTML = buildTableHTML([item]);
    const tr = measureBox.querySelector('tbody tr');
    const h = tr ? tr.getBoundingClientRect().height + theadHeight : 80;
    if (h <= maxHeightPx) {
      return [item];
    }
    const textParts = String(item.progress || item.task || '').split('\n');
    const half = Math.max(1, Math.ceil(textParts.length / 2));
    return [
      {
        ...item,
        progress: textParts.slice(0, half).join('\n'),
        includeSignature: false
      },
      {
        ...item,
        id: `${item.id}-cont`,
        progress: textParts.slice(half).join('\n')
      }
    ];
  }

  for (let i = 0; i < logs.length; i++) {
    const rec = logs[i];
    const descText = rec.cleanDetail ?? cleanDescriptionOnly(rec);
    if (!descText) continue;

    numberedCount += 1;
    const entryHtml = buildLogEntryHTML(rec, numberedCount);
    const nextEntries = [...currentEntries, entryHtml];
    const nextH = measureChunkRowHeight(nextEntries, currentImages, currentLinks);

    if (nextH > maxHeightPx && currentEntries.length > 0) {
      flushChunk(false);
      currentEntries = [entryHtml];
    } else {
      currentEntries = nextEntries;
    }
  }

  for (let j = 0; j < uniqueImages.length; j += 2) {
    const pairImgs = uniqueImages.slice(j, j + 2);
    const exceedsSixLimit = currentImages.length + pairImgs.length > MAX_IMAGES_PER_PAGE;
    const nextImgs = [...currentImages, ...pairImgs];
    const nextH = measureChunkRowHeight(currentEntries, nextImgs, currentLinks);

    if (
      (exceedsSixLimit || nextH > maxHeightPx) &&
      (currentEntries.length > 0 || currentImages.length > 0)
    ) {
      flushChunk(false);
      currentImages = [...pairImgs];
    } else {
      currentImages = nextImgs;
    }
  }

  if (uniqueLinks.length > 0) {
    const nextLinks = [...currentLinks, ...uniqueLinks];
    const nextH = measureChunkRowHeight(currentEntries, currentImages, nextLinks);
    if (nextH > maxHeightPx && (currentEntries.length > 0 || currentImages.length > 0)) {
      flushChunk(false);
      currentLinks = nextLinks;
    } else {
      currentLinks = nextLinks;
    }
  }

  flushChunk(true);
  return chunks.length > 0 ? chunks : [item];
}

function computePagedRows(items, assesseeName, thaiMonthText) {
  const measureBox = document.getElementById('pagination-measure-box');
  const topicGroups = groupItemsByTopic(items);

  if (!measureBox) return topicGroups;

  const mmToPx = 3.7795275591;
  const sheetInnerHeight = (210 - 20) * mmToPx;

  measureBox.innerHTML = buildSheet1HeaderHTML(assesseeName, thaiMonthText);
  const header1Height = measureBox.firstElementChild
    ? measureBox.firstElementChild.getBoundingClientRect().height + 10
    : 135;

  measureBox.innerHTML = `
    <table class="pa-grid-table">
      <colgroup>
        <col style="width: 28%;" />
        <col style="width: 55%;" />
        <col style="width: 17%;" />
      </colgroup>
      <thead>
        <tr>
          <th>ภาระงานตามข้อตกลงการปฏิบัติงาน</th>
          <th>รายงานความก้าวหน้าการปฏิบัติงานตามตัวชี้วัดเป้าหมายความสำเร็จของภาระงาน</th>
          <th>ปัญหา/อุปสรรค</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
  `;
  const theadHeight = measureBox.querySelector('thead')
    ? measureBox.querySelector('thead').getBoundingClientRect().height + 6
    : 38;

  const pages = [];

  topicGroups.forEach((group, groupIndex) => {
    const item = group[0];
    if (!item) return;

    const hasSignature = Boolean(item.includeSignature);
    const signatureAllowance = hasSignature ? 115 : 14;
    const availableHeight =
      groupIndex === 0
        ? Math.max(180, sheetInnerHeight - header1Height - theadHeight - (hasSignature ? 105 : 8))
        : Math.max(200, sheetInnerHeight - theadHeight - signatureAllowance);

    const splitChunks = splitItemIntoFittedPages(item, availableHeight, measureBox, theadHeight);
    splitChunks.forEach((chunk) => {
      pages.push([chunk]);
    });
  });

  measureBox.innerHTML = '';
  return pages.length > 0 ? pages : topicGroups;
}

function renderAllPages(preserveSelection = false) {
  const mount = document.getElementById('pages-mount');
  if (!mount) return;

  let activeMeta = null;
  if (preserveSelection && document.activeElement) {
    const activeEl = document.activeElement;
    if (activeEl.classList && activeEl.classList.contains('editable-cell')) {
      activeMeta = {
        itemId: activeEl.dataset.itemId,
        field: activeEl.dataset.field
      };
    }
  }

  document.title = `รายงานความก้าวหน้าการปฏิบัติงาน — ${appState.assessee || 'บุคลากร'}`;

  const thaiMonthText = formatThaiMonthYear(appState.monthValue);
  let pagedRows = [];
  try {
    pagedRows = computePagedRows(appState.items, appState.assessee, thaiMonthText);
  } catch (_err) {
    pagedRows = groupItemsByTopic(appState.items);
  }

  if (!Array.isArray(pagedRows) || pagedRows.length === 0) {
    pagedRows = groupItemsByTopic(buildItemsForPerson(appState.assessee));
  }

  mount.innerHTML = pagedRows
    .map((rowsForPage, pageIdx) => {
      const pageNumber = pageIdx + 1;
      const headerBlock =
        pageIdx === 0 ? buildSheet1HeaderHTML(appState.assessee, thaiMonthText) : '';
      const tableBlock = buildTableHTML(rowsForPage);
      const showSignature = rowsForPage.some((it) => it.includeSignature);
      const signatureBlock = showSignature ? buildSignatureBlockHTML(appState.assessee) : '';

      return `
        <div class="sheet-container">
          <article class="a4-sheet" aria-label="แผ่นรายงานหน้า ${pageNumber}">
            ${headerBlock}
            ${tableBlock}
            ${signatureBlock}
          </article>
          <div class="sheet-page-number">${pageNumber}</div>
        </div>
      `;
    })
    .join('');

  if (activeMeta) {
    const target = mount.querySelector(
      `.editable-cell[data-item-id="${CSS.escape(activeMeta.itemId)}"][data-field="${CSS.escape(activeMeta.field)}"]`
    );
    if (target) {
      target.focus();
    }
  }
}

function getFilteredStaff(queryText) {
  const directory = getStaffDirectory();
  const q = String(queryText ?? '').trim().toLowerCase();
  if (!q) {
    return directory.map((name, index) => ({ name, number: index + 1 }));
  }
  return directory
    .map((name, index) => ({ name, number: index + 1 }))
    .filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        `${entry.number}. ${entry.name}`.toLowerCase().includes(q)
    );
}

function openStaffPopup(queryText = '') {
  const popup = document.getElementById('staff-dropdown-popup');
  const input = document.getElementById('input-assessee');
  if (!popup || !input) return;

  const matches = getFilteredStaff(queryText);
  popupActiveIndex = matches.length > 0 ? 0 : -1;

  if (matches.length === 0) {
    popup.innerHTML = `<div class="staff-popup-empty">ไม่พบรายชื่อที่ตรงกับคำค้นหา</div>`;
  } else {
    popup.innerHTML = matches
      .map((entry, idx) => {
        const isSelected = entry.name === appState.assessee;
        const isActive = idx === popupActiveIndex;
        const classes = [
          'staff-popup-item',
          isSelected ? 'is-selected' : '',
          isActive && !isSelected ? 'is-active' : ''
        ]
          .filter(Boolean)
          .join(' ');
        return `
          <button
            type="button"
            class="${classes}"
            data-staff-name="${escapeHtml(entry.name)}"
            role="option"
            aria-selected="${isSelected ? 'true' : 'false'}"
          >
            <span>${entry.number}. ${escapeHtml(entry.name)}</span>
          </button>
        `;
      })
      .join('');
  }

  popup.classList.remove('hidden');
  input.setAttribute('aria-expanded', 'true');
}

function closeStaffPopup() {
  const popup = document.getElementById('staff-dropdown-popup');
  const input = document.getElementById('input-assessee');
  if (popup) popup.classList.add('hidden');
  if (input) input.setAttribute('aria-expanded', 'false');
  popupActiveIndex = -1;
}

function selectStaffName(staffName, closeAfter = true) {
  const trimmed = String(staffName ?? '').trim();
  if (!trimmed) return;

  appState.assessee = trimmed;
  const input = document.getElementById('input-assessee');
  if (input) {
    input.value = trimmed;
  }

  loadItemsForCurrentSelection();
  persistState();
  renderAllPages(false);

  if (closeAfter) {
    closeStaffPopup();
  }
}

function initApp() {
  restoreLastSelection();

  const assesseeInput = document.getElementById('input-assessee');
  const toggleBtn = document.getElementById('btn-toggle-staff-popup');
  const popup = document.getElementById('staff-dropdown-popup');
  const monthInput = document.getElementById('input-month');
  const syncBtn = document.getElementById('btn-sync-sheet');

  if (assesseeInput) {
    assesseeInput.value = appState.assessee;

    assesseeInput.addEventListener('focus', () => {
      openStaffPopup('');
    });

    assesseeInput.addEventListener('input', (e) => {
      const val = e.target.value;
      const directory = getStaffDirectory();
      const exactMatch = directory.find((name) => name === val.trim());
      if (exactMatch) {
        selectStaffName(exactMatch, false);
        openStaffPopup(val);
      } else {
        openStaffPopup(val);
      }
    });

    assesseeInput.addEventListener('keydown', (e) => {
      if (!popup || popup.classList.contains('hidden')) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          openStaffPopup(assesseeInput.value);
        }
        return;
      }

      const optionButtons = Array.from(popup.querySelectorAll('.staff-popup-item'));
      if (optionButtons.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        popupActiveIndex = (popupActiveIndex + 1) % optionButtons.length;
        optionButtons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === popupActiveIndex));
        optionButtons[popupActiveIndex].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        popupActiveIndex = (popupActiveIndex - 1 + optionButtons.length) % optionButtons.length;
        optionButtons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === popupActiveIndex));
        optionButtons[popupActiveIndex].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = optionButtons[popupActiveIndex] || optionButtons[0];
        if (chosen) {
          selectStaffName(chosen.dataset.staffName, true);
        }
      } else if (e.key === 'Escape') {
        closeStaffPopup();
      }
    });
  }

  if (toggleBtn && assesseeInput && popup) {
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (popup.classList.contains('hidden')) {
        assesseeInput.focus();
        openStaffPopup('');
      } else {
        closeStaffPopup();
      }
    });
  }

  if (popup) {
    popup.addEventListener('click', (e) => {
      const btn = e.target.closest('.staff-popup-item');
      if (!btn) return;
      selectStaffName(btn.dataset.staffName, true);
    });
  }

  document.addEventListener('click', (e) => {
    const insideControl = e.target.closest('.control-panel');
    if (!insideControl) {
      closeStaffPopup();
    }
  });

  if (monthInput) {
    monthInput.value = appState.monthValue;
    monthInput.addEventListener('change', (e) => {
      appState.monthValue = e.target.value || '2026-11';
      loadItemsForCurrentSelection();
      persistState();
      renderAllPages(true);
    });
  }

  if (syncBtn) {
    syncBtn.addEventListener('click', () => {
      fetchPaReportsFromGoogleSheet(true);
    });
  }

  const mount = document.getElementById('pages-mount');
  if (mount && !mount.dataset.bound) {
    mount.dataset.bound = 'true';
    mount.addEventListener('input', (e) => {
      const cell = e.target.closest('.editable-cell');
      if (!cell) return;
      const itemId = cell.dataset.itemId;
      const field = cell.dataset.field;
      const found = appState.items.find((it) => it.id === itemId);
      if (found && field) {
        const logList = cell.querySelector('.sheet-log-list');
        if (field === 'progress' && logList) {
          const clone = cell.cloneNode(true);
          const cloneLogs = clone.querySelector('.sheet-log-list');
          if (cloneLogs) cloneLogs.remove();
          found[field] = clone.textContent;
        } else {
          found[field] = cell.textContent;
        }
        persistState();
      }
    });

    mount.addEventListener(
      'blur',
      (e) => {
        if (e.target.classList && e.target.classList.contains('editable-cell')) {
          renderAllPages(false);
        }
      },
      true
    );
  }

  renderAllPages(false);
  fetchPaReportsFromGoogleSheet(false);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp, { once: true });
} else {
  initApp();
}

let resizeTimeout = null;
window.addEventListener('resize', () => {
  if (resizeTimeout) clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    renderAllPages(true);
  }, 120);
});