import React, { useState, useMemo, useCallback, useEffect, useRef, createContext, useContext } from "react";
import {
  Plus, Trash2, Send, Download, Truck, CheckCircle2, Circle, AlertTriangle,
  Lock, Pencil, Check, Loader2, Wifi, Users, Moon, Mountain, Search,
  Snowflake, Upload, FileSpreadsheet, ChevronLeft, ChevronRight, MapPin, Compass, CopyPlus, RotateCcw,
} from "lucide-react";
import { RETURNS_WH, RETURNS_STORES, WAREHOUSES, KARAKOL_WAREHOUSES, KARAKOL_POINT, KARAKOL_STORES, STORES_NO_KARAKOL, STORES_NO_YUG, STORES_NO_SEVER, STORES_HLEBZAVOD, STORES_ZHASHYLCHA, HOLOD_YUG_STORES, YUG_WAREHOUSE_IDS, REGION_WAREHOUSE_IDS, OSH_WAREHOUSE_IDS, TRANSIT_WAREHOUSE_IDS, MAIN_AUTO_ORDER_CODES, AUTO_ORDER_CODES, BAZAR_KORGON_POINT, OSH_POINT, BAZAR_KORGON_STORES, OSH_STORES, SEVER_WAREHOUSE_IDS, SEVER_STORES, COEFFICIENT, PALLET_UNLOAD_SEC, POINT_UNLOAD_SEC } from "../data/reference";
import { subscribeToUnlocks, setUnlockFlag, unlockKey,
  subscribeToDay, makeEmptyRow, emptyDay, seedVehiclesForDay, saveWarehouseRows, setSubmitted, saveVehicles,
  subscribeToZhashylchaDay, setZhashylchaSubmitted, saveZhashylchaRows, saveZhashylchaVehicles, seedZhashylchaVehicles,
  emptyKarakolDay, subscribeToKarakolDay, saveKarakolRows, setKarakolSubmitted,
  emptyHolodYugDay, subscribeToHolodYugDay, saveHolodYugRows, setHolodYugSubmitted, makeEmptyYugRow,
  emptyBazarKorgonDay, subscribeToBazarKorgonDay, saveBazarKorgonRows, setBazarKorgonSubmitted,
  emptyOshDay, subscribeToOshDay, saveOshRows, setOshSubmitted,
  emptyTransitBkDay, subscribeToTransitBkDay, saveTransitBkRows, setTransitBkSubmitted,
  emptyTransitOshDay, subscribeToTransitOshDay, saveTransitOshRows, setTransitOshSubmitted,
  emptySeverDay, subscribeToSeverDay, saveSeverRows, setSeverSubmitted, SEVER_ZH_KEYS,
  emptyReturnsDay, subscribeToReturnsDay, saveReturnsRows, setReturnsSubmitted,
} from "../lib/dayStore";
import { parseTmsRoutes, downloadWarehouseWorkbook } from "../lib/warehouseExport";
import { downloadReturnsWorkbook, downloadWorkbook, downloadZhashylchaWorkbook, downloadKarakolWorkbook, buildKarakolTransfers, downloadHolodYugWorkbook, buildBazarKorgonTransfers, buildOshTransfers, downloadBazarKorgonWorkbook, downloadOshWorkbook, buildTransitBkTransfers, buildTransitOshTransfers, downloadTransitBkWorkbook, downloadTransitOshWorkbook, downloadSeverWorkbook } from "../lib/exportExcel";
import {
  YUG_ZH_SHIP_POINT, YUG_ZH_GROUP, YUG_ZH_NAME, nextShipDate, stepShipDate, weekdayShort, BK_OSH_SHIP_WEEKDAYS, boxesToPallets as yugBoxesToPallets,
  collapseYugRows, parseYugFile, yugPallets,
} from "../lib/yug";

const ACCENT = {
  emerald: { text: "text-emerald-700", bg: "bg-emerald-600", dot: "bg-emerald-500" },
  orange: { text: "text-orange-700", bg: "bg-orange-600", dot: "bg-orange-500" },
  indigo: { text: "text-indigo-700", bg: "bg-indigo-600", dot: "bg-indigo-500" },
  sky: { text: "text-sky-700", bg: "bg-sky-600", dot: "bg-sky-500" },
  rose: { text: "text-rose-700", bg: "bg-rose-600", dot: "bg-rose-500" },
  amber: { text: "text-amber-700", bg: "bg-amber-600", dot: "bg-amber-500" },
  violet: { text: "text-violet-700", bg: "bg-violet-600", dot: "bg-violet-500" },
  cyan: { text: "text-cyan-700", bg: "bg-cyan-600", dot: "bg-cyan-500" },
  teal: { text: "text-teal-700", bg: "bg-teal-600", dot: "bg-teal-500" },
  lime: { text: "text-lime-700", bg: "bg-lime-600", dot: "bg-lime-500" },
  fuchsia: { text: "text-fuchsia-700", bg: "bg-fuchsia-600", dot: "bg-fuchsia-500" },
};

const todayISO = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};

// Срок подачи для складов «сегодня на завтра» (КЦП, Сендвичи): до 23:30 по Бишкеку.
// После срока лист за эту дату блокируется, если данные не отправлены; за прошедшие даты — тоже.
const SUBMIT_DEADLINE_MIN = 23 * 60 + 30; // 23:30
const SUBMIT_DEADLINE_LABEL = "23:30";
const bishkekNow = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bishkek", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return { iso: `${get("year")}-${get("month")}-${get("day")}`, hour: parseInt(get("hour"), 10), minute: parseInt(get("minute"), 10) };
};
const isPastDeadline = (dateIso, now) => dateIso < now.iso || (dateIso === now.iso && now.hour * 60 + now.minute >= SUBMIT_DEADLINE_MIN);
// Блокировка по сроку подачи: у складов, подающих накануне, лист на дату отгрузки S закрывается после 23:30 дня S−1.
// У КЦП и Сендвичей на вкладке выбрана дата подачи (S−1), поэтому срок считается от неё самой.
// Все склады, кроме Жашылчи, подают накануне: лист на дату отгрузки D закрывается после 23:30 дня D−1 (и для прошлых дат).
const isDateClosed = (dateIso, now) => Boolean(dateIso) && isPastDeadline(addDaysIso(dateIso, -1), now);
const isSubmitBlocked = (w, dateIso, submitted, now) => !!w && !submitted && isDateClosed(dateIso, now);
// ---- Возвраты: строка = отправитель (store), получатель (receiver), паллеты / роллы / коробки ----
const returnsIssues = (r) => {
  const qty = r.pallets !== "" || r.rolls !== "" || r.boxes !== "";
  const hasData = Boolean(r.store || r.receiver || qty);
  if (!hasData) return { hasData: false, incomplete: false };
  const missingSender = !r.store;
  const missingReceiver = !r.receiver;
  const missingQty = !qty;
  const same = Boolean(r.store) && r.store === r.receiver;
  return { hasData: true, missingSender, missingReceiver, missingQty, same, incomplete: missingSender || missingReceiver || missingQty || same };
};
const returnsSubmitCheck = (wh, allRows) => {
  const rows = allRows.filter((r) => returnsIssues(r).hasData);
  if (rows.length === 0) return "Нет заполненных строк для отправки";
  const bad = rows.filter((r) => returnsIssues(r).incomplete).length;
  if (bad > 0) return bad === 1 ? "Одна строка заполнена не полностью — проверьте подсвеченные поля" : `${bad} строк заполнены не полностью — проверьте подсвеченные поля`;
  return null;
};
// отправленные возвраты → строки выгрузки: точка отгрузки = отправитель, точка доставки = получатель
const consolidateReturns = (dayData) => {
  if (!dayData.submitted_returns) return [];
  return (dayData.rows_returns || [])
    .filter((r) => returnsIssues(r).hasData && (r.order || "").trim())
    .map((r) => {
      const pallets = parseInt(r.pallets, 10) || 0;
      const rolls = parseInt(r.rolls, 10) || 0;
      const boxes = parseInt(r.boxes, 10) || 0;
      const total = Math.ceil((pallets + rolls * COEFFICIENT + boxesToPallets(boxes)) * 100) / 100;
      const weight = Math.round(((pallets + boxesToPallets(boxes)) * PALLET_KG + rolls * ROLL_KG) * 100) / 100;
      return { id: r.id, order: r.order.trim(), sender: r.store, receiver: r.receiver, pallets, rolls, boxes, total, weight, unloadSec: PALLET_UNLOAD_SEC };
    });
};

// Перенос заказов с прошлого дня: читаем лист прошлой даты один раз и кладём копию в текущий лист.
// Номера заказов не переносятся (автономера присваиваются заново), в ОТЛ данные уходят только по кнопке «Отправить».
const rowHasAny = (r) => ["store", "receiver", "pallets", "rolls", "euro", "american", "boxes", "weight", "volume"].some((k) => String(r[k] ?? "").trim() !== "");
const fetchRowsOnce = (subscribe, dateIso, whId) =>
  new Promise((resolve, reject) => {
    let done = false;
    let unsub = null;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      setTimeout(() => unsub && unsub(), 0);
      fn(v);
    };
    unsub = subscribe(dateIso, (data) => finish(resolve, data[`rows_${whId}`] || []), (e) => finish(reject, e));
  });
const copyPrevDay = async ({ subscribe, prevDate, whId, wh, date, currentRows, patch, showToast, autoNumbers = true }) => {
  try {
    const prev = (await fetchRowsOnce(subscribe, prevDate, whId)).filter(rowHasAny);
    if (!prev.length) return showToast(`За ${fmtDateRu(prevDate)} заказов нет`);
    if (currentRows.some(rowHasAny) && !window.confirm(`В списке уже есть данные. Заменить их заказами за ${fmtDateRu(prevDate)}?`)) return;
    const fresh = prev.map((r) => ({ ...r, id: makeEmptyRow().id, order: "" }));
    patch(() => (autoNumbers ? assignAutoOrders(fresh, wh, date) : fresh));
    showToast(`Перенесено заказов: ${fresh.length} (за ${fmtDateRu(prevDate)}). Проверьте данные и отправьте в ОТЛ кнопкой`);
  } catch {
    showToast("Не удалось загрузить заказы прошлого дня — проверьте связь");
  }
};

// Разрешения ОТЛ на подачу после срока: { "<вкладка>__<дата>__<склад>": true }
const UnlockCtx = createContext({ unlocks: {}, requestUnlock: () => {} });
const OTL_UNLOCK_CODE = "OTL-2026"; // код ОТЛ для снятия блокировки — при необходимости поменять здесь
function useSheetBlocked(scope, date, whId, submitted) {
  const now = useBishkekNow();
  const { unlocks, requestUnlock } = useContext(UnlockCtx);
  const key = unlockKey(scope, date, whId);
  const closed = isDateClosed(date, now);
  const unlocked = Boolean(unlocks[key]);
  return { blocked: !submitted && closed && !unlocked, reopened: !submitted && closed && unlocked, request: () => requestUnlock(key) };
}
function useBishkekNow() {
  const [now, setNow] = useState(bishkekNow);
  useEffect(() => {
    const t = setInterval(() => setNow(bishkekNow()), 30000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const fmtDateRu = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

const sanitizeQty = (raw) => {
  if (raw === "") return "";
  const digitsOnly = raw.replace(/[^\d]/g, "");
  if (digitsOnly !== "") return String(parseInt(digitsOnly, 10));
  const num = parseFloat(raw.replace(",", "."));
  if (!isNaN(num)) return String(Math.ceil(num));
  return "";
};

// вес — допускаем дробные значения (весы могут показывать граммы)
const sanitizeWeight = (raw) => {
  if (raw === "") return "";
  let v = raw.replace(",", ".").replace(/[^\d.]/g, "");
  const parts = v.split(".");
  if (parts.length > 2) v = parts[0] + "." + parts.slice(1).join("");
  return v;
};

// паллеты с шагом 0.5 (только для Жашылча — евро/американцы могут быть дробными)
const sanitizeHalfStep = (raw) => {
  if (raw === "") return "";
  const num = parseFloat(raw.replace(",", "."));
  if (isNaN(num) || num < 0) return "";
  return String(Math.round(num * 2) / 2);
};

// коэффициенты веса для складов без ручного ввода (кг за паллето-эквивалент)
const PALLET_KG = 300;
const ROLL_KG = 250;

// пересчёт американских паллет в обычные (евро) для Садыгалиева-сыпучка
const EURO_AMERICAN_COEF = 1.2;

// коробки → паллето-эквивалент: до 20 шт — 0.5 паллеты, от 20 до 40 — целая паллета,
// дальше по той же логике (каждые следующие 20 коробок = ещё +0.5 паллеты)
// half — сколько коробок в 0,5 паллеты (по умолчанию 20; у КЦП, Сендвичей, ККЦП и Хлебзавода 15: 30 коробок = паллета)
const boxesToPallets = (boxes, half = 20) => (boxes > 0 ? Math.ceil(boxes / half) * 0.5 : 0);

const rowIssues = (r, requiresWeight = false, qtyMode = "default", requiresCategory = false) => {
  const qtyFilled =
    qtyMode === "euroAmerican" ? (r.euro !== "" || r.american !== "") :
    qtyMode === "euroAmericanBoxes" ? (r.euro !== "" || r.american !== "" || r.boxes !== "") :
    qtyMode === "palletsBoxes" ? (r.pallets !== "" || r.boxes !== "") :
    qtyMode === "boxes" ? r.boxes !== "" :
    qtyMode === "pallets" ? r.pallets !== "" :
    qtyMode === "palletsAmericanBoxes" ? (r.pallets !== "" || r.american !== "" || r.boxes !== "") :
    (r.pallets !== "" || r.rolls !== "");
  const hasData = Boolean(r.order.trim() || r.store || qtyFilled || (r.weight && r.weight !== "") || r.category);
  if (!hasData) {
    return { hasData: false, missingOrder: false, missingStore: false, missingQty: false, missingWeight: false, missingCategory: false, incomplete: false };
  }
  const missingOrder = !r.order.trim();
  const missingStore = !r.store;
  const missingQty = !qtyFilled;
  const missingWeight = requiresWeight && (!r.weight || r.weight === "");
  const missingCategory = requiresCategory && !r.category;
  return {
    hasData: true, missingOrder, missingStore, missingQty, missingWeight, missingCategory,
    incomplete: missingOrder || missingStore || missingQty || missingWeight || missingCategory,
  };
};

// товарные категории — для складов, где категория выбирается по каждому заказу отдельно
const CATEGORY_OPTIONS = ["Сухой", "Оборудование", "Сыпучка", "Заморозка", "СП", "Охлажденка"];

// магазины, которые встречаются в списке склада больше одного раза —
// на один магазин может быть только один заказ
// byCategory — склад, где на один магазин можно несколько заказов, но с разными категориями:
// дублем считается только пара «магазин + категория»
const storeDupKey = (r, byCategory = false) => {
  const k = r.store.trim().toLowerCase();
  return byCategory ? `${k}|${r.category || ""}` : k;
};
const findDuplicateStores = (rows, byCategory = false) => {
  const counts = {};
  rows.forEach((r) => {
    if (!r.store.trim()) return;
    const key = storeDupKey(r, byCategory);
    if (!key) return;
    counts[key] = (counts[key] || 0) + 1;
  });
  return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
};

const TABS = ["prigorodnoe", "argo", "pto", "sagadalieva", "sagadalieva_zamorozka", "hlebzavod", "kkcp", "kcp", "sendvichi", "umut", "transit_yug", "transit_sever", "returns", "zhashylcha", "karakol", "bazar_korgon", "osh", "transit", "sever", "holod_yug", "otl", "wh_export"];

// список времени погрузки для выбора у ТС
const LOAD_TIME_OPTIONS = Array.from({ length: 11 }, (_, i) => `${String(8 + i).padStart(2, "0")}:00`);

// точки старта для собственных ТС (у ТК точки старта нет — поле неактивно)
const START_POINT_OPTIONS = ["Центральный офис", "РЦ Пригородное", "РЦ Ак-Орго", "РЦ Жашылча", "РЦ Садыгалиева - сыпучка", "РЦ Садыгалиева - заморозка", "РЦ РМ и ПТО", "РЦ Транзит Юг", "РЦ Транзит Север"];

// перевозчик — теперь фиксированный список, а не свободный текст
// ТК больше не используется — весь транспорт свой

// товарная группа для выгрузки — по складу
const GROUP_BY_WAREHOUSE = {
  prigorodnoe: "Сухой",
  argo: "Сухой",
  pto: "Оборудование",
  sagadalieva: "Сыпучка",
  sagadalieva_zamorozka: "Заморозка",
  hlebzavod: "СП",
  kkcp: "СП",
  kcp: "СП",
  sendvichi: "СП",
  umut: "",
};

// склад основной вкладки с учётом автонумерации заказов (КЦП/Сендвичи — в WAREHOUSES, остальные — по коду)
const mainWh = (w) => (w && MAIN_AUTO_ORDER_CODES[w.id] ? { ...w, autoOrderCode: MAIN_AUTO_ORDER_CODES[w.id] } : w);

// список складов направления с кодами автонумерации (dir — ключ в AUTO_ORDER_CODES)
const withAuto = (list, dir) => list.map((w) => (AUTO_ORDER_CODES[dir][w.id] ? { ...w, autoOrderCode: AUTO_ORDER_CODES[dir][w.id] } : w));

// ISO-дата + n дней
const addDaysIso = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

// дата, на которую склад подаёт заказы: у КЦП и Сендвичей — «сегодня на завтра»
const whShipDate = (wh, dateIso) => (wh && wh.shipNextDay ? addDaysIso(dateIso, 1) : dateIso);

// автономер заказа: ддммгг (дата отгрузки) + трёхзначный код склада + порядковый номер (2 цифры)
// РАЗОВО (ноябрь 2026): КЦП и Сендвичи — заказы с номерами на 25.11 уже загружены в TMS (прежний сдвиг даты +1 день),
// поэтому для листа на отгрузку 25.11 номер строится от даты 23.11 (231126…), чтобы не было дублей.
// С листов на 26.11 и далее — обычная логика (дата отгрузки). После 25.11.2026 эту таблицу можно удалить.
const ORDER_PREFIX_DATE_ONCE = {
  kcp: { "2026-11-25": "2026-11-23" },
  sendvichi: { "2026-11-25": "2026-11-23" },
};
const autoOrderPrefix = (wh, dateIso) => {
  const shipIso = whShipDate(wh, dateIso);
  const prefixIso = (ORDER_PREFIX_DATE_ONCE[wh.id] || {})[shipIso] || shipIso;
  const [y, m, d] = prefixIso.split("-");
  return `${d}${m}${y.slice(2)}${wh.autoOrderCode}`;
};
// проставляет номера строкам с данными, у которых номера ещё нет; уже выданные номера не меняются
// номер вида «дата + код склада + №» с неверной датой (например, от прежнего сдвига +1 день) приводится к дате листа,
// порядковый номер сохраняется
const fixAutoOrder = (order, wh, dateIso) => {
  if (!wh || !wh.autoOrderCode) return order;
  const o = String(order || "").trim();
  const m = o.match(new RegExp(`^\\d{6}${wh.autoOrderCode}(\\d+)$`));
  if (!m) return order;
  const prefix = autoOrderPrefix(wh, dateIso);
  return o.startsWith(prefix) ? order : `${prefix}${m[1]}`;
};
const assignAutoOrders = (rowsIn, wh, dateIso) => {
  if (!wh || !wh.autoOrderCode) return rowsIn;
  const rows = rowsIn.map((r) => (r.order ? { ...r, order: fixAutoOrder(r.order, wh, dateIso) } : r));
  const prefix = autoOrderPrefix(wh, dateIso);
  let seq = 0;
  rows.forEach((r) => {
    const o = (r.order || "").trim();
    if (o.startsWith(prefix)) seq = Math.max(seq, parseInt(o.slice(prefix.length), 10) || 0);
  });
  return rows.map((r) => {
    if ((r.order || "").trim()) return r;
    if (!(r.store || ["pallets", "rolls", "euro", "american", "boxes"].some((k) => r[k] !== "" && r[k] != null))) return r;
    seq += 1;
    return { ...r, order: `${prefix}${String(seq).padStart(2, "0")}` };
  });
};

// очистка значения поля строки заказа по его типу
const sanitizeField = (field, value) => {
  if (field === "pallets" || field === "rolls" || field === "euro" || field === "american" || field === "boxes") return sanitizeQty(value);
  if (field === "weight") return sanitizeWeight(value);
  return value;
};

// проверка перед отправкой склада в ОТЛ: возвращает текст ошибки или null
const submitCheck = (wh, allRows, duplicateOrders) => {
  const qtyMode = wh.qtyMode || "default";
  const rows = allRows.filter((r) => rowIssues(r, wh.requiresWeight, qtyMode, wh.perOrderCategory).hasData);
  if (rows.length === 0) return "Нет заполненных строк для отправки";
  const incompleteCount = rows.filter((r) => rowIssues(r, wh.requiresWeight, qtyMode, wh.perOrderCategory).incomplete).length;
  if (incompleteCount > 0) {
    return incompleteCount === 1
      ? "Одна строка заполнена не полностью — проверьте подсвеченные поля"
      : `${incompleteCount} строк заполнены не полностью — проверьте подсвеченные поля`;
  }
  if (rows.some((r) => duplicateOrders.has(r.order.trim().toLowerCase()))) {
    return "Есть повторяющиеся номера заказов — исправьте перед отправкой";
  }
  const dupStores = findDuplicateStores(rows, wh.storeDupByCategory);
  if (rows.some((r) => dupStores.has(storeDupKey(r, wh.storeDupByCategory)))) {
    return wh.storeDupByCategory
      ? "На один магазин в одной категории может быть только один заказ — исправьте повторы"
      : "На один магазин может быть только один заказ — исправьте повторяющиеся магазины";
  }
  return null;
};

// дубли номеров заказов среди заданных складов
const findDuplicateOrders = (warehouses, dayData) => {
  const counts = {};
  warehouses.forEach((w) => {
    (dayData[`rows_${w.id}`] || []).forEach((r) => {
      const key = r.order.trim().toLowerCase();
      if (!key) return;
      counts[key] = (counts[key] || 0) + 1;
    });
  });
  return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
};

// консолидация отправленных заказов складов в плоский список (для ОТЛ и выгрузки)
const consolidateRows = (warehouses, dayData) => {
  const rows = [];
  warehouses.forEach((w) => {
    if (!dayData[`submitted_${w.id}`]) return;
    const qtyMode = w.qtyMode || "default";
    (dayData[`rows_${w.id}`] || []).forEach((r) => {
      if (!r.order.trim()) return;
      const weight = w.requiresWeight ? parseFloat(r.weight) || 0 : null;

      let pallets = null, rolls = null, euro = null, american = null, boxes = null, total;

      if (qtyMode === "euroAmerican") {
        euro = parseInt(r.euro, 10) || 0;
        american = parseInt(r.american, 10) || 0;
        total = Math.ceil((euro + american * EURO_AMERICAN_COEF) * 100) / 100;
      } else if (qtyMode === "boxes") {
        boxes = parseInt(r.boxes, 10) || 0;
        total = Math.ceil(boxesToPallets(boxes, w.boxesHalfPallet) * 100) / 100;
      } else if (qtyMode === "pallets") {
        pallets = parseInt(r.pallets, 10) || 0;
        total = pallets;
      } else if (qtyMode === "palletsBoxes") {
        pallets = parseInt(r.pallets, 10) || 0;
        boxes = parseInt(r.boxes, 10) || 0;
        total = Math.ceil((pallets + boxesToPallets(boxes, w.boxesHalfPallet)) * 100) / 100;
      } else if (qtyMode === "palletsAmericanBoxes") {
        pallets = parseInt(r.pallets, 10) || 0;
        american = parseInt(r.american, 10) || 0;
        boxes = parseInt(r.boxes, 10) || 0;
        total = Math.ceil((pallets + american * EURO_AMERICAN_COEF + boxesToPallets(boxes)) * 100) / 100;
      } else {
        pallets = parseInt(r.pallets, 10) || 0;
        rolls = parseInt(r.rolls, 10) || 0;
        total = Math.ceil((pallets + rolls * COEFFICIENT) * 100) / 100;
      }

      const fallbackWeight = (qtyMode === "palletsBoxes" || qtyMode === "palletsAmericanBoxes" || qtyMode === "boxes" || qtyMode === "pallets") ? total * PALLET_KG : (pallets || 0) * PALLET_KG + (rolls || 0) * ROLL_KG;
      const unloadSec = w.unloadPerPalletSec || PALLET_UNLOAD_SEC;
      const pointUnloadSec = w.pointUnloadSec || POINT_UNLOAD_SEC;

      rows.push({
        id: r.id, whId: w.id, warehouse: w.name, shipPoint: w.shipPoint, accent: w.accent,
        order: r.order.trim(), store: r.store || "—",
        pallets, rolls, euro, american, boxes,
        weight: weight === null ? Math.round(fallbackWeight * 100) / 100 : Math.round(weight * 100) / 100,
        total,
        unloadSec, pointUnloadSec,
        shiftDay: Boolean(w.shipNextDay),
        group: w.perOrderCategory ? (r.category || "") : (GROUP_BY_WAREHOUSE[w.id] || ""),
      });
    });
  });
  return rows;
};

// ---------------------------------------------------------------------------
// Холод Юг: вспомогательные функции
// ---------------------------------------------------------------------------

// склады Холода Юга с той же формой, что и на основных вкладках
const YUG_WH_IDS = ["sagadalieva_zamorozka", "hlebzavod", "kkcp", "kcp"];
// на Холоде Юг КЦП (Кулинария) подаёт только паллеты (без коробок)
const YUG_WH_OVERRIDES = { kcp: { qtyMode: "pallets" } };
const YUG_WHS = withAuto(YUG_WH_IDS.map((id) => {
  const w = WAREHOUSES.find((x) => x.id === id);
  return YUG_WH_OVERRIDES[id] ? { ...w, ...YUG_WH_OVERRIDES[id] } : w;
}), "yug");
// ПТО в Караколе, Базар-Коргоне и Оше подаёт паллеты и коробки (вместо роллов)
const ptoBoxes = (list) => list.map((w) => (w.id === "pto" ? { ...w, qtyMode: "palletsBoxes" } : w));
const REGION_WHS = ptoBoxes(withAuto(REGION_WAREHOUSE_IDS.map((id) => WAREHOUSES.find((w) => w.id === id)), "bazar_korgon"));
const OSH_WHS = ptoBoxes(withAuto(OSH_WAREHOUSE_IDS.map((id) => WAREHOUSES.find((w) => w.id === id)), "osh"));
const KARAKOL_WHS = ptoBoxes(withAuto(KARAKOL_WAREHOUSES, "karakol"));
const TR_BK_WHS = withAuto(TRANSIT_WAREHOUSE_IDS.map((id) => WAREHOUSES.find((w) => w.id === id)), "transit_bk");
const TR_OSH_WHS = withAuto(TRANSIT_WAREHOUSE_IDS.map((id) => WAREHOUSES.find((w) => w.id === id)), "transit_osh");
// в «Регионах» у Хлебзавода категория выбирается по каждому заказу (Заморозка / Сухой),
// и на один магазин можно несколько заказов — с разными категориями
// в «Регионах» у Хлебзавода товарной категории нет (как на основной вкладке)
// КЦП и Сендвичи в «Регионах» подаются на выбранную дату (без сдвига «сегодня на завтра», как на основной вкладке)
const SEVER_WH_OVERRIDES = { kcp: { shipNextDay: false }, sendvichi: { shipNextDay: false }, hlebzavod: { perOrderCategory: false, storeDupByCategory: false } };
const SEVER_WHS = withAuto(SEVER_WAREHOUSE_IDS.map((id) => {
  const w = WAREHOUSES.find((x) => x.id === id);
  return SEVER_WH_OVERRIDES[id] ? { ...w, ...SEVER_WH_OVERRIDES[id] } : w;
}), "sever");
const SEVER_ZH_FORMS = [
  { id: "zh_milk", name: "Жашылча · Молоко", accent: "cyan" },
  { id: "zh_sof", name: "Жашылча · СОФ", accent: "cyan" },
];
const SEVER_STATUS_WHS = [...SEVER_WHS, ...SEVER_ZH_FORMS];
const SPECIAL_TABS = {
  returns: { label: "Возвраты", Icon: RotateCcw, accent: "rose" },
  zhashylcha: { label: "РЦ Жашылча", Icon: Moon, accent: "cyan" },
  karakol: { label: "Каракол", Icon: Mountain, accent: "fuchsia" },
  bazar_korgon: { label: "РЦ Базар-Коргон", Icon: MapPin, accent: "orange" },
  osh: { label: "РЦ Ош", Icon: MapPin, accent: "emerald" },
  transit: { label: "Транзиты", Icon: Send, accent: "teal" },
  sever: { label: "Регионы", Icon: Compass, accent: "indigo" },
  holod_yug: { label: "Холод Юг", Icon: Snowflake, accent: "sky" },
  otl: { label: "Для ОТЛ", Icon: Truck, accent: null },
  wh_export: { label: "Выгрузка для складов", Icon: FileSpreadsheet, accent: null },
};
const YUG_TR_NAME = "Транзит Юг";
const YUG_TR_SHIP_POINT = "РЦ Транзит Юг";
const YUG_TR_CATEGORIES = ["Заморозка", "Охлажденка"];
const YUG_STATUS_WHS = [
  { id: "sagadalieva_zamorozka", name: "Садыгалиева (заморозка)", accent: "rose" },
  { id: "zhashylcha", name: YUG_ZH_NAME, accent: "cyan" },
  { id: "transit_yug", name: YUG_TR_NAME, accent: "teal" },
  { id: "hlebzavod", name: "Хлебзавод", accent: "amber" },
  { id: "kkcp", name: "ККЦП", accent: "violet" },
  { id: "kcp", name: "КЦП (Кулинария)", accent: "cyan" },
];

const yugHasData = (r) => Boolean(String(r.order || "").trim() || r.store || r.weight || r.volume || r.boxes);
// needsCategory — для Транзит Юга: у каждого заказа выбирается товарная группа
// allowBoxes — Транзит Юг: количество можно указать коробками вместо веса/объёма
const yugIssues = (r, needsCategory = false, weightOnly = false, allowBoxes = false) => {
  const hasData = yugHasData(r) || Boolean(r.category);
  if (!hasData) return { hasData: false, missingOrder: false, missingStore: false, missingQty: false, missingCategory: false, incomplete: false };
  const missingOrder = !String(r.order || "").trim();
  const missingStore = !r.store;
  const hasBoxes = allowBoxes && parseInt(r.boxes, 10) > 0;
  const missingQty = weightOnly ? !(parseFloat(r.weight) > 0) : !(parseFloat(r.weight) > 0) && !(parseFloat(r.volume) > 0) && !hasBoxes;
  const missingCategory = needsCategory && !r.category;
  return { hasData: true, missingOrder, missingStore, missingQty, missingCategory, incomplete: missingOrder || missingStore || missingQty || missingCategory };
};

// повторная загрузка файла: заказы с тем же номером обновляются, новые добавляются,
// остальные строки не трогаем
const mergeYugLines = (rows, lines, weightOnly = false) => {
  const next = rows.filter(yugHasData).map((r) => ({ ...r }));
  const byOrder = new Map();
  next.forEach((r, i) => {
    const k = String(r.order || "").trim().toLowerCase();
    if (k) byOrder.set(k, i);
  });
  let added = 0, updated = 0;
  lines.forEach((l) => {
    const k = l.order.trim().toLowerCase();
    const patch = { rawStore: l.rawName, weight: String(l.weight), volume: weightOnly ? "" : String(l.volume) };
    if (byOrder.has(k)) {
      const i = byOrder.get(k);
      next[i] = { ...next[i], ...patch, store: l.store || next[i].store };
      updated += 1;
    } else {
      byOrder.set(k, next.length);
      next.push({ ...makeEmptyYugRow(), order: l.order, store: l.store, ...patch });
      added += 1;
    }
  });
  return { rows: next.length ? next : [makeEmptyYugRow()], added, updated };
};

// плоский список для ОТЛ и выгрузки: Садыгалиева (заморозка), Хлебзавод, ККЦП + Жашылча и Транзит Юг (схлопнутые по магазинам)
const buildYugConsolidated = (yDay) => {
  const list = consolidateRows(YUG_WHS, yDay);
  if (yDay.submitted_zhashylcha) {
    collapseYugRows(yDay.rows_zhashylcha || []).forEach((g) => {
      list.push({
        id: g.key, whId: "zhashylcha", warehouse: YUG_ZH_NAME, shipPoint: YUG_ZH_SHIP_POINT, accent: "cyan",
        order: g.order, store: g.store || "—",
        pallets: g.pallets, rolls: null, euro: null, american: null, boxes: null,
        weight: Math.round(g.weight * 100) / 100,
        total: g.pallets,
        unloadSec: PALLET_UNLOAD_SEC,
        group: YUG_ZH_GROUP,
      });
    });
  }
  if (yDay.submitted_transit_yug) {
    collapseYugRows(yDay.rows_transit_yug || []).forEach((g) => {
      list.push({
        id: g.key, whId: "transit_yug", warehouse: YUG_TR_NAME, shipPoint: YUG_TR_SHIP_POINT, accent: "teal",
        order: g.order, store: g.store || "—",
        pallets: g.pallets, rolls: null, euro: null, american: null, boxes: g.boxes > 0 ? g.boxes : null,
        weight: Math.round(g.weight * 100) / 100,
        total: g.pallets,
        unloadSec: PALLET_UNLOAD_SEC,
        group: g.category || "",
      });
    });
  }
  return list;
};

// ---------------------------------------------------------------------------
// Выбор магазина с поиском: можно набрать номер или часть названия
// ("глобус 10", "spar 7", "токмок", "45"), стрелки ↑↓ и Enter — выбор.
// Список выпадает поверх таблицы (position: fixed), поэтому не обрезается
// контейнером с прокруткой.
// ---------------------------------------------------------------------------

const normName = (s) => s.toLowerCase().replace(/ё/g, "е");
const squash = (s) => normName(s).replace(/[\s\-_.()]/g, "");

const searchStores = (query, list) => {
  const raw = normName(query).trim();
  if (!raw) return list;
  const q = squash(raw);
  const tokens = raw.split(/\s+/);
  const scored = [];
  list.forEach((s) => {
    const sq = squash(s);
    const lower = normName(s);
    let rank = -1;
    if (sq.includes(q)) {
      if (sq.startsWith(q)) {
        const next = sq[q.length];
        rank = /\d$/.test(q) && next && /\d/.test(next) ? 1 : 0;
      } else rank = 2;
    } else if (tokens.every((t) => lower.includes(t))) {
      rank = 3;
    }
    if (rank >= 0) scored.push({ s, rank });
  });
  return scored.sort((a, b) => a.rank - b.rank).map((x) => x.s);
};

// stores — список для выбора: по умолчанию все магазины, кроме магазинов Каракола
function StoreSelect({ value, onChange, disabled, hasError, stores = STORES_NO_KARAKOL }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const found = searchStores(query, stores);
    return query === "" && value ? ["", ...found] : found;
  }, [query, value, stores]);

  const updatePos = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < 220 && r.top > below;
    setPos({
      left: r.left,
      width: Math.max(r.width, 280),
      top: up ? undefined : r.bottom + 4,
      bottom: up ? window.innerHeight - r.top + 4 : undefined,
      maxH: Math.max(120, Math.min(280, (up ? r.top : below) - 12)),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onScroll = (e) => {
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) return;
      updatePos();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, updatePos]);

  // подсвеченный пункт всегда в видимой части списка
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-i="${hi}"]`);
    const l = listRef.current;
    if (!el) return;
    if (el.offsetTop < l.scrollTop) l.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = el.offsetTop + el.offsetHeight - l.clientHeight;
  }, [hi, open, items]);

  const openList = () => {
    if (disabled) return;
    setQuery("");
    setHi(0);
    updatePos();
    setOpen(true);
  };
  const choose = (s) => {
    onChange(s);
    setOpen(false);
    inputRef.current?.blur();
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (items.length > 0) choose(items[hi] ?? items[0]); }
    else if (e.key === "Escape") { setOpen(false); inputRef.current?.blur(); }
  };

  const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-400";
  const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        disabled={disabled}
        value={open ? query : value}
        title={value}
        placeholder={open && value ? value : "— выбрать магазин —"}
        onFocus={openList}
        onChange={(e) => { setQuery(e.target.value); setHi(0); if (!open) { updatePos(); setOpen(true); } }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        className={`w-full text-sm rounded-md border pl-2 pr-7 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 bg-white ${hasError ? errBorder : okBorder}`}
      />
      <Search size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-300 pointer-events-none" />
      {open && pos && (
        <div
          ref={listRef}
          onMouseDown={(e) => e.preventDefault()}
          style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}
          className="z-50 overflow-y-auto bg-white border border-stone-300 rounded-lg shadow-lg py-1"
        >
          {items.length === 0 ? (
            <div className="px-3 py-2 text-sm text-stone-400">Ничего не найдено</div>
          ) : (
            items.map((s, i) => (
              <div
                key={s || "__clear"}
                data-i={i}
                onClick={() => choose(s)}
                onMouseEnter={() => setHi(i)}
                className={`px-3 py-1.5 text-sm cursor-pointer ${i === hi ? "bg-stone-100" : ""} ${s === "" ? "text-stone-400 italic" : s === value ? "font-semibold text-stone-900" : "text-stone-700"}`}
              >
                {s === "" ? "— очистить выбор —" : s}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// Региональная вкладка с обычными формами складов (Базар-Коргон, Ош, Север):
// подписка на дату, правка строк (debounce), проверки и отправка, консолидация
function useRegionDay({ date, store, warehouses, label, scope, unlocks = {}, check = submitCheck, saveTimers, showToast }) {
  const [day, setDay] = useState(store.empty());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const unsub = store.subscribe(
      date,
      (data) => {
        setDay(data);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const duplicates = useMemo(() => findDuplicateOrders(warehouses, day), [warehouses, day]);
  const consolidated = useMemo(() => consolidateRows(warehouses, day), [warehouses, day]);

  const patchRows = useCallback(
    (whId, updater) => {
      setDay((current) => {
        const nextRows = updater(current[`rows_${whId}`] || []);
        const next = { ...current, [`rows_${whId}`]: nextRows };
        const key = `${label}_rows_${whId}`;
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          store.saveRows(date, whId, nextRows).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date]
  );
  const update = (whId, rowId, field, value) => {
    const wh = warehouses.find((w) => w.id === whId);
    patchRows(whId, (rows) =>
      assignAutoOrders(rows.map((r) => (r.id === rowId ? { ...r, [field]: sanitizeField(field, value) } : r)), wh, date)
    );
  };
  const add = (whId) => patchRows(whId, (rows) => [...rows, makeEmptyRow()]);
  const remove = (whId, rowId) =>
    patchRows(whId, (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));
  const submit = async (whId) => {
    const wh = warehouses.find((w) => w.id === whId);
    if (!day[`submitted_${whId}`] && isDateClosed(date, bishkekNow()) && !unlocks[unlockKey(scope, date, whId)]) {
      return showToast("Заблокировано: данные не поданы вовремя (срок — накануне до 23:30)");
    }
    const rowsToSend = assignAutoOrders(day[`rows_${whId}`] || [], wh, date);
    const err = check(wh, rowsToSend, findDuplicateOrders(warehouses, { ...day, [`rows_${whId}`]: rowsToSend }));
    if (err) return showToast(err);
    try {
      // сначала гарантированно сохраняем строки, потом ставим «отправлено» —
      // иначе при сбое записи можно отправить пустой список
      patchRows(whId, (rows) => assignAutoOrders(rows, wh, date));
      await store.saveRows(date, whId, rowsToSend);
      await store.setSubmitted(date, whId, true);
      showToast(`${label} · ${wh.name}: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlock = (whId) => store.setSubmitted(date, whId, false).catch(() => showToast("Не удалось изменить статус"));
  const copyPrev = (whId) =>
    copyPrevDay({
      subscribe: store.subscribe, prevDate: addDaysIso(date, -1), whId, wh: warehouses.find((w) => w.id === whId), date,
      currentRows: day[`rows_${whId}`] || [], patch: (fn) => patchRows(whId, fn), showToast,
    });

  return { day, loading, duplicates, consolidated, update, add, remove, submit, unlock, patchRows, copyPrev };
}

const BK_STORE = { empty: emptyBazarKorgonDay, subscribe: subscribeToBazarKorgonDay, saveRows: saveBazarKorgonRows, setSubmitted: setBazarKorgonSubmitted };
const TR_BK_STORE = { empty: emptyTransitBkDay, subscribe: subscribeToTransitBkDay, saveRows: saveTransitBkRows, setSubmitted: setTransitBkSubmitted };
const TR_OSH_STORE = { empty: emptyTransitOshDay, subscribe: subscribeToTransitOshDay, saveRows: saveTransitOshRows, setSubmitted: setTransitOshSubmitted };
const RETURNS_STORE = { empty: emptyReturnsDay, subscribe: subscribeToReturnsDay, saveRows: saveReturnsRows, setSubmitted: setReturnsSubmitted };
const RETURNS_WHS = [RETURNS_WH];
const OSH_STORE = { empty: emptyOshDay, subscribe: subscribeToOshDay, saveRows: saveOshRows, setSubmitted: setOshSubmitted };
const SEVER_STORE = { empty: emptySeverDay, subscribe: subscribeToSeverDay, saveRows: saveSeverRows, setSubmitted: setSeverSubmitted };

export default function ShipmentApp() {
  const [date, setDate] = useState(todayISO());
  const [nowBk, setNowBk] = useState(bishkekNow);
  useEffect(() => {
    const t = setInterval(() => setNowBk(bishkekNow()), 30000);
    return () => clearInterval(t);
  }, []);
  const [unlocks, setUnlocks] = useState({});
  useEffect(() => subscribeToUnlocks(setUnlocks, () => {}), []);
  const [day, setDay] = useState(emptyDay());
  const [loadingDay, setLoadingDay] = useState(true);
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState("prigorodnoe");
  const [zhStatus, setZhStatus] = useState({ milk: false, sof: false });
  // Каракол: отдельная коллекция, следует календарю сверху
  const [kDay, setKDay] = useState(emptyKarakolDay());
  const [kLoading, setKLoading] = useState(true);
  const [karakolSub, setKarakolSub] = useState("prigorodnoe");
  // Холод Юг: свой календарь (пн, ср, пт, сб) и своя коллекция
  const [yDate, setYDate] = useState(() => nextShipDate(todayISO()));
  const [yDay, setYDay] = useState(emptyHolodYugDay());
  const [yLoading, setYLoading] = useState(true);
  const [yugSub, setYugSub] = useState("sagadalieva_zamorozka");

  // лёгкая отдельная подписка только на статус Жашылчи (для строки статусов
  // на вкладке «Для ОТЛ») — сами заказы сюда не подтягиваются, контур отдельный
  useEffect(() => {
    const unsub = subscribeToZhashylchaDay(
      todayISO(),
      (data) => setZhStatus({ milk: Boolean(data.submitted_milk), sof: Boolean(data.submitted_sof) }),
      () => {}
    );
    return unsub;
  }, []);

  // Каракол: подписка на выбранную дату (нужна и вкладке «Каракол»,
  // и строке статусов на вкладке «Для ОТЛ»)
  useEffect(() => {
    setKLoading(true);
    const unsub = subscribeToKarakolDay(
      date,
      (data) => {
        setKDay(data);
        setKLoading(false);
      },
      () => setKLoading(false)
    );
    return unsub;
  }, [date]);

  // Холод Юг: подписка на выбранную дату отгрузки (нужна и своей вкладке,
  // и строке статусов на вкладке «Для ОТЛ»)
  useEffect(() => {
    setYLoading(true);
    const unsub = subscribeToHolodYugDay(
      yDate,
      (data) => {
        setYDay(data);
        setYLoading(false);
      },
      () => setYLoading(false)
    );
    return unsub;
  }, [yDate]);

  // подписка в реальном времени — если склад или ОТЛ поменяли что-то,
  // все остальные видят это без перезагрузки
  useEffect(() => {
    setLoadingDay(true);
    const unsub = subscribeToDay(
      date,
      (data) => {
        // самовосстановление: если список машин пуст (например, поле
        // случайно удалили в консоли Firestore) — подставляем свежий
        // список из справочника и сразу сохраняем его обратно
        if (!data.vehicles || data.vehicles.length === 0) {
          const seeded = seedVehiclesForDay();
          setDay({ ...data, vehicles: seeded });
          saveVehicles(date, seeded).catch(() => {});
        } else {
          setDay(data);
        }
        setLoadingDay(false);
      },
      () => setLoadingDay(false)
    );
    return unsub;
  }, [date]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const requestUnlock = (key) => {
    const code = window.prompt("Разрешить подачу после срока. Введите код ОТЛ:");
    if (code === null) return;
    if (code.trim() !== OTL_UNLOCK_CODE) return showToast("Неверный код ОТЛ");
    setUnlockFlag(key, true).then(() => showToast("Подача открыта ОТЛ")).catch(() => showToast("Не удалось открыть — проверьте связь"));
  };

  const duplicateOrders = useMemo(() => findDuplicateOrders(WAREHOUSES, day), [day]);
  const karakolDuplicateOrders = useMemo(() => findDuplicateOrders(KARAKOL_WHS, kDay), [kDay]);

  // ---- склад: строки заказов (debounce перед записью в Firestore) ----
  // отдельный таймер на каждую цель сохранения (по складу + отдельно для машин) —
  // иначе быстрое редактирование одного места отменяет ещё не сработавшее
  // сохранение другого места, и данные тихо теряются
  const saveTimers = useRef({});
  // РЦ Базар-Коргон, РЦ Ош, Север — свои коллекции, следуют календарю сверху
  const [bkDate, setBkDate] = useState(() => nextShipDate(todayISO(), BK_OSH_SHIP_WEEKDAYS));
  const [oshDate, setOshDate] = useState(() => nextShipDate(todayISO(), BK_OSH_SHIP_WEEKDAYS));
  const changeBkOshDate = (setter) => (iso) => {
    if (!iso) return;
    const snapped = nextShipDate(iso, BK_OSH_SHIP_WEEKDAYS);
    if (snapped !== iso) showToast(`Отгрузка бывает только по пн, ср, пт и сб — выбрана ближайшая: ${fmtDateRu(snapped)}`);
    setter(snapped);
  };
  const bk = useRegionDay({ date: bkDate, store: BK_STORE, warehouses: REGION_WHS, label: "Базар-Коргон", scope: "РЦ Базар-Коргон", unlocks, saveTimers, showToast });
  const osh = useRegionDay({ date: oshDate, store: OSH_STORE, warehouses: OSH_WHS, label: "Ош", scope: "РЦ Ош", unlocks, saveTimers, showToast });
  const ret = useRegionDay({ date, store: RETURNS_STORE, warehouses: RETURNS_WHS, label: "Возвраты", scope: "Возвраты", unlocks, check: returnsSubmitCheck, saveTimers, showToast });
  const trBk = useRegionDay({ date, store: TR_BK_STORE, warehouses: TR_BK_WHS, label: "Транзиты → Базар-Коргон", scope: "Транзиты → Базар-Коргон", unlocks, saveTimers, showToast });
  const trOsh = useRegionDay({ date, store: TR_OSH_STORE, warehouses: TR_OSH_WHS, label: "Транзиты → Ош", scope: "Транзиты → Ош", unlocks, saveTimers, showToast });
  const [trTo, setTrTo] = useState("bk");
  const [trBkSub, setTrBkSub] = useState("transit_yug");
  const [trOshSub, setTrOshSub] = useState("transit_yug");
  const trBkTransfers = useMemo(() => buildTransitBkTransfers(date, trBk.consolidated), [date, trBk.consolidated]);
  const trOshTransfers = useMemo(() => buildTransitOshTransfers(date, trOsh.consolidated), [date, trOsh.consolidated]);
  const sever = useRegionDay({ date, store: SEVER_STORE, warehouses: SEVER_WHS, label: "Регионы", scope: "Регионы", unlocks, saveTimers, showToast });
  const [severSub, setSeverSub] = useState("sagadalieva_zamorozka");
  const [bkSub, setBkSub] = useState("prigorodnoe");
  const [oshSub, setOshSub] = useState("prigorodnoe");
  const bkTransfers = useMemo(() => buildBazarKorgonTransfers(bkDate, bk.consolidated), [bkDate, bk.consolidated]);
  const oshTransfers = useMemo(() => buildOshTransfers(oshDate, osh.consolidated), [oshDate, osh.consolidated]);

  // Север · РЦ Жашылча (Молоко и СОФ): строки из файла 1С + ручные правки, как у Жашылчи в Холод Юг
  const severZhUpdate = (key, rowId, field, value) =>
    sever.patchRows(key, (rows) =>
      rows.map((r) => {
        if (r.id !== rowId) return r;
        const v = field === "weight" || field === "volume" ? sanitizeWeight(value) : value;
        return { ...r, [field]: v };
      })
    );
  const severZhAdd = (key) => sever.patchRows(key, (rows) => [...rows, makeEmptyYugRow()]);
  const severZhRemove = (key, rowId) =>
    sever.patchRows(key, (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));
  const severZhFile = async (key, file) => {
    if (!file) return;
    let buf;
    try {
      buf = await file.arrayBuffer();
    } catch {
      return showToast("Не удалось прочитать файл");
    }
    const res = parseYugFile(buf, SEVER_STORES);
    if (res.error) return showToast(res.error);
    const merged = mergeYugLines(sever.day[`rows_${key}`] || [], res.lines, key === "zh_sof");
    sever.patchRows(key, () => merged.rows);
    const noStore = res.lines.filter((l) => !l.store).length;
    showToast(
      `Загружено: новых ${merged.added}, обновлено ${merged.updated}` + (noStore ? `, магазин не найден: ${noStore} — выберите вручную` : "")
    );
  };
  const severZhSubmit = async (key) => {
    const rows = (sever.day[`rows_${key}`] || []).filter(yugHasData);
    if (rows.length === 0) return showToast("Нет заполненных строк для отправки");
    const bad = rows.filter((r) => yugIssues(r, false, key === "zh_sof").incomplete).length;
    if (bad > 0) return showToast(bad === 1 ? "Одна строка заполнена не полностью — проверьте подсвеченные поля" : `${bad} строк заполнены не полностью — проверьте подсвеченные поля`);
    const seen = new Set();
    for (const r of rows) {
      const k = r.order.trim().toLowerCase();
      if (seen.has(k)) return showToast("Есть повторяющиеся номера заказов — исправьте перед отправкой");
      seen.add(k);
    }
    try {
      await saveSeverRows(date, key, sever.day[`rows_${key}`] || []);
      await setSeverSubmitted(date, key, true);
      showToast(`Регионы · ${SEVER_ZH_FORMS.find((f) => f.id === key).name}: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const severZhUnlock = (key) => setSeverSubmitted(date, key, false).catch(() => showToast("Не удалось изменить статус"));

  // выгрузка Севера: склады + Жашылча (заказы одного магазина объединены, паллеты по весу/объёму)
  const severConsolidated = useMemo(() => {
    const list = [...sever.consolidated];
    SEVER_ZH_KEYS.forEach((key) => {
      if (!sever.day[`submitted_${key}`]) return;
      collapseYugRows(sever.day[`rows_${key}`] || [], key === "zh_sof").forEach((g) => {
        list.push({
          id: `${key}_${g.key}`, whId: key, warehouse: SEVER_ZH_FORMS.find((f) => f.id === key).name,
          shipPoint: YUG_ZH_SHIP_POINT, accent: "cyan",
          order: g.order, store: g.store || "—",
          pallets: g.pallets, rolls: null, euro: null, american: null, boxes: null,
          weight: Math.round(g.weight * 100) / 100,
          total: g.pallets,
          unloadSec: PALLET_UNLOAD_SEC,
          group: YUG_ZH_GROUP,
        });
      });
    });
    return list;
  }, [sever.consolidated, sever.day]);
  const patchWarehouseRows = useCallback(
    (whId, updater) => {
      setDay((current) => {
        const nextRows = updater(current[`rows_${whId}`] || []);
        const next = { ...current, [`rows_${whId}`]: nextRows };
        const key = `rows_${whId}`;
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          saveWarehouseRows(date, whId, nextRows).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [date]
  );

  const updateRow = (whId, rowId, field, value) => {
    const whCfg = mainWh(WAREHOUSES.find((w) => w.id === whId));
    patchWarehouseRows(whId, (rows) =>
      assignAutoOrders(
        rows.map((r) => {
          if (r.id !== rowId) return r;
          return { ...r, [field]: sanitizeField(field, value) };
        }),
        whCfg, date
      )
    );
  };
  const pasteQty = (whId, rowId, field, raw) => updateRow(whId, rowId, field, sanitizeQty(raw));
  const addRow = (whId) => patchWarehouseRows(whId, (rows) => [...rows, makeEmptyRow()]);
  const removeRow = (whId, rowId) =>
    patchWarehouseRows(whId, (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));

  const submitWarehouse = async (whId) => {
    const wh = WAREHOUSES.find((w) => w.id === whId);
    if (isSubmitBlocked(wh, date, day[`submitted_${whId}`], bishkekNow()) && !unlocks[unlockKey("Склад", date, whId)]) {
      return showToast("Заблокировано: данные не поданы вовремя (срок — накануне до 23:30)");
    }
    // строки с данными, но без номера (если такие остались) получают автономер перед отправкой
    const rowsToSend = assignAutoOrders(day[`rows_${whId}`] || [], mainWh(wh), date);
    const err = submitCheck(wh, rowsToSend, findDuplicateOrders(WAREHOUSES, { ...day, [`rows_${whId}`]: rowsToSend }));
    if (err) return showToast(err);
    try {
      patchWarehouseRows(whId, (rows) => assignAutoOrders(rows, mainWh(wh), date));
      await saveWarehouseRows(date, whId, rowsToSend);
      await setSubmitted(date, whId, true);
      showToast(`${wh.name}: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockWarehouse = (whId) => setSubmitted(date, whId, false).catch(() => showToast("Не удалось изменить статус"));

  // ---- Каракол: строки заказов (свой debounce-таймер на каждый склад) ----
  const patchKarakolRows = useCallback(
    (whId, updater) => {
      setKDay((current) => {
        const nextRows = updater(current[`rows_${whId}`] || []);
        const next = { ...current, [`rows_${whId}`]: nextRows };
        const key = `k_rows_${whId}`;
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          saveKarakolRows(date, whId, nextRows).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [date]
  );
  const updateKarakolRow = (whId, rowId, field, value) => {
    const kwh = KARAKOL_WHS.find((w) => w.id === whId);
    patchKarakolRows(whId, (rows) =>
      assignAutoOrders(rows.map((r) => (r.id === rowId ? { ...r, [field]: sanitizeField(field, value) } : r)), kwh, date)
    );
  };
  const copyPrevKarakol = (whId) =>
    copyPrevDay({
      subscribe: subscribeToKarakolDay, prevDate: addDaysIso(date, -1), whId, wh: KARAKOL_WHS.find((w) => w.id === whId), date,
      currentRows: kDay[`rows_${whId}`] || [], patch: (fn) => patchKarakolRows(whId, fn), showToast,
    });
  const addKarakolRow = (whId) => patchKarakolRows(whId, (rows) => [...rows, makeEmptyRow()]);
  const removeKarakolRow = (whId, rowId) =>
    patchKarakolRows(whId, (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));

  const submitKarakol = async (whId) => {
    const wh = KARAKOL_WHS.find((w) => w.id === whId); // с учётом режима ПТО (паллеты + коробки)
    const rowsToSend = assignAutoOrders(kDay[`rows_${whId}`] || [], wh, date);
    const err = submitCheck(wh, rowsToSend, findDuplicateOrders(KARAKOL_WHS, { ...kDay, [`rows_${whId}`]: rowsToSend }));
    if (err) return showToast(err);
    try {
      patchKarakolRows(whId, (rows) => assignAutoOrders(rows, KARAKOL_WHS.find((w) => w.id === whId), date));
      await saveKarakolRows(date, whId, rowsToSend);
      await setKarakolSubmitted(date, whId, true);
      showToast(`Каракол · ${wh.name}: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockKarakol = (whId) => setKarakolSubmitted(date, whId, false).catch(() => showToast("Не удалось изменить статус"));

  // ---- Холод Юг ----
  const changeYugDate = (iso) => {
    if (!iso) return;
    const snapped = nextShipDate(iso);
    if (snapped !== iso) showToast(`Выбрана дата отгрузки: ${fmtDateRu(snapped)}`);
    setYDate(snapped);
  };

  const patchYugRows = useCallback(
    (key, updater) => {
      setYDay((current) => {
        const nextRows = updater(current[`rows_${key}`] || []);
        const next = { ...current, [`rows_${key}`]: nextRows };
        const tkey = `y_rows_${key}`;
        if (saveTimers.current[tkey]) clearTimeout(saveTimers.current[tkey]);
        saveTimers.current[tkey] = setTimeout(() => {
          saveHolodYugRows(yDate, key, nextRows).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [yDate]
  );

  // Садыгалиева (заморозка), Хлебзавод, ККЦП в Холод Юг — та же форма, что и на основных вкладках
  const updateYugWh = (whId, rowId, field, value) => {
    const ywh = YUG_WHS.find((w) => w.id === whId);
    patchYugRows(whId, (rows) =>
      assignAutoOrders(rows.map((r) => (r.id === rowId ? { ...r, [field]: sanitizeField(field, value) } : r)), ywh, yDate)
    );
  };
  const yugPrevDate = () => stepShipDate(yDate, -1);
  const copyPrevYugWh = (whId) =>
    copyPrevDay({
      subscribe: subscribeToHolodYugDay, prevDate: yugPrevDate(), whId, wh: YUG_WHS.find((w) => w.id === whId), date: yDate,
      currentRows: yDay[`rows_${whId}`] || [], patch: (fn) => patchYugRows(whId, fn), showToast,
    });
  const copyPrevYugTr = () =>
    copyPrevDay({
      subscribe: subscribeToHolodYugDay, prevDate: yugPrevDate(), whId: "transit_yug", wh: null, date: yDate,
      currentRows: yDay.rows_transit_yug || [], patch: (fn) => patchYugRows("transit_yug", fn), showToast, autoNumbers: false,
    });
  const addYugWh = (whId) => patchYugRows(whId, (rows) => [...rows, makeEmptyRow()]);
  const removeYugWh = (whId, rowId) =>
    patchYugRows(whId, (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));
  const submitYugWh = async (whId) => {
    const wh = YUG_WHS.find((w) => w.id === whId);
    const rowsToSend = assignAutoOrders(yDay[`rows_${whId}`] || [], wh, yDate);
    const err = submitCheck(wh, rowsToSend, findDuplicateOrders(YUG_WHS, { ...yDay, [`rows_${whId}`]: rowsToSend }));
    if (err) return showToast(err);
    try {
      patchYugRows(whId, (rows) => assignAutoOrders(rows, wh, yDate));
      await saveHolodYugRows(yDate, whId, rowsToSend);
      await setHolodYugSubmitted(yDate, whId, true);
      showToast(`Холод Юг · ${wh.name}: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockYugWh = (whId) => setHolodYugSubmitted(yDate, whId, false).catch(() => showToast("Не удалось изменить статус"));

  // Жашылча (Холод Юг): строки из файла 1С + ручные правки
  const updateYugZh = (rowId, field, value) =>
    patchYugRows("zhashylcha", (rows) =>
      rows.map((r) => {
        if (r.id !== rowId) return r;
        const v = field === "weight" || field === "volume" ? sanitizeWeight(value) : value;
        return { ...r, [field]: v };
      })
    );
  const addYugZh = () => patchYugRows("zhashylcha", (rows) => [...rows, makeEmptyYugRow()]);
  const removeYugZh = (rowId) =>
    patchYugRows("zhashylcha", (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));

  // Транзит Юг (Холод Юг): вручную — номер, магазин, вес, товарная группа
  const updateYugTr = (rowId, field, value) =>
    patchYugRows("transit_yug", (rows) =>
      rows.map((r) => {
        if (r.id !== rowId) return r;
        const v = field === "weight" || field === "volume" ? sanitizeWeight(value) : field === "boxes" ? sanitizeQty(value) : value;
        return { ...r, [field]: v };
      })
    );
  const addYugTr = () => patchYugRows("transit_yug", (rows) => [...rows, makeEmptyYugRow()]);
  const removeYugTr = (rowId) =>
    patchYugRows("transit_yug", (rows) => (rows.length > 1 ? rows.filter((r) => r.id !== rowId) : rows));
  const submitYugTr = async () => {
    const rows = (yDay.rows_transit_yug || []).filter((r) => yugIssues(r, true, false, true).hasData);
    if (rows.length === 0) return showToast("Нет заполненных строк для отправки");
    const bad = rows.filter((r) => yugIssues(r, true, false, true).incomplete).length;
    if (bad > 0) return showToast(bad === 1 ? "Одна строка заполнена не полностью — проверьте подсвеченные поля" : `${bad} строк заполнены не полностью — проверьте подсвеченные поля`);
    const seen = new Set();
    for (const r of rows) {
      const k = r.order.trim().toLowerCase();
      if (seen.has(k)) return showToast("Есть повторяющиеся номера заказов — исправьте перед отправкой");
      seen.add(k);
    }
    try {
      await setHolodYugSubmitted(yDate, "transit_yug", true);
      showToast("Холод Юг · Транзит Юг: данные отправлены в транспортный отдел");
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockYugTr = () => setHolodYugSubmitted(yDate, "transit_yug", false).catch(() => showToast("Не удалось изменить статус"));

  const loadYugFile = async (file) => {
    if (!file) return;
    let buf;
    try {
      buf = await file.arrayBuffer();
    } catch {
      return showToast("Не удалось прочитать файл");
    }
    const res = parseYugFile(buf);
    if (res.error) return showToast(res.error);
    if (res.dates.length > 0 && (res.dates.length > 1 || res.dates[0] !== yDate)) {
      const list = res.dates.map(fmtDateRu).join(", ");
      const ok = window.confirm(
        `В файле дата отгрузки: ${list}, а выбрана ${fmtDateRu(yDate)}.\n\nВсё равно загрузить заказы в список на ${fmtDateRu(yDate)}?`
      );
      if (!ok) return;
    }
    const merged = mergeYugLines(yDay.rows_zhashylcha || [], res.lines);
    patchYugRows("zhashylcha", () => merged.rows);
    const noStore = res.lines.filter((l) => !l.store).length;
    showToast(
      `Загружено: новых ${merged.added}, обновлено ${merged.updated}` + (noStore ? `, магазин не найден: ${noStore} — выберите вручную` : "")
    );
  };

  const submitYugZh = async () => {
    const rows = (yDay.rows_zhashylcha || []).filter(yugHasData);
    if (rows.length === 0) return showToast("Нет заполненных строк для отправки");
    const bad = rows.filter((r) => yugIssues(r).incomplete).length;
    if (bad > 0) return showToast(bad === 1 ? "Одна строка заполнена не полностью — проверьте подсвеченные поля" : `${bad} строк заполнены не полностью — проверьте подсвеченные поля`);
    const seen = new Set();
    for (const r of rows) {
      const k = r.order.trim().toLowerCase();
      if (seen.has(k)) return showToast("Есть повторяющиеся номера заказов — исправьте перед отправкой");
      seen.add(k);
    }
    try {
      await setHolodYugSubmitted(yDate, "zhashylcha", true);
      showToast("Холод Юг · Жашылча: данные отправлены в транспортный отдел");
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockYugZh = () => setHolodYugSubmitted(yDate, "zhashylcha", false).catch(() => showToast("Не удалось изменить статус"));

  // ---- ОТЛ: транспорт ----
  const patchVehicles = useCallback(
    (updater) => {
      setDay((current) => {
        const next = { ...current, vehicles: updater(current.vehicles || []) };
        const key = "vehicles";
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          saveVehicles(date, next.vehicles).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [date]
  );
  const addVehicle = () =>
    patchVehicles((vs) => [
      ...vs,
      { id: Math.random().toString(36).slice(2, 10), extId: "", plate: "", carrier: "УмайГрупп", driverLastName: "", driverFirstName: "", pallets: "", tons: "", skills: "", from: "08:00", to: "19:00", start: "", bodyType: "РЕФ", gb: false, maxPoints: "", custom: true, ready: false },
    ]);
  const updateVehicle = (id, field, value) => patchVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, [field]: value } : v)));
  const removeVehicle = (id) => patchVehicles((vs) => vs.filter((v) => v.id !== id));

  // номера автонумерации КЦП/Сендвичей с неверной датой (от прежнего сдвига +1 день) исправляются при выгрузке
  const consolidated = useMemo(
    () =>
      consolidateRows(WAREHOUSES, day).map((r) => {
        const w = WAREHOUSES.find((x) => x.id === r.whId);
        return w && w.autoOrderCode ? { ...r, order: fixAutoOrder(r.order, w, date) } : r;
      }),
    [day, date]
  );
  const karakolConsolidated = useMemo(() => consolidateRows(KARAKOL_WHS, kDay), [kDay]);
  const karakolTransfers = useMemo(() => buildKarakolTransfers(date, karakolConsolidated), [date, karakolConsolidated]);
  const yugDuplicates = useMemo(() => findDuplicateOrders(YUG_WHS, yDay), [yDay]);
  const yugConsolidated = useMemo(() => buildYugConsolidated(yDay), [yDay]);

  const exportExcel = () => {
    if (consolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов");
    const readyCount = (day.vehicles || []).filter((v) => v.ready && v.carrier !== "ТК").length;
    if (readyCount === 0) return showToast("Сначала проставьте готовность хотя бы одного ТС на вкладке «Транспорт»");
    downloadWorkbook(date, consolidated, day.vehicles);
    showToast("Файл сформирован и скачан");
  };

  const exportKarakol = () => {
    if (karakolConsolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов Каракола");
    downloadKarakolWorkbook(date, karakolConsolidated);
    showToast("Файл Каракола сформирован и скачан");
  };

  const exportBk = () => {
    if (bk.consolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов");
    downloadBazarKorgonWorkbook(bkDate, bk.consolidated);
    showToast("Файл РЦ Базар-Коргон сформирован и скачан");
  };
  const exportOsh = () => {
    if (osh.consolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов");
    downloadOshWorkbook(oshDate, osh.consolidated);
    showToast("Файл РЦ Ош сформирован и скачан");
  };
  const exportTrBk = () => {
    if (trBk.consolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки транзитов");
    downloadTransitBkWorkbook(date, trBk.consolidated);
    showToast("Файл «Транзиты → Базар-Коргон» сформирован и скачан");
  };
  const exportTrOsh = () => {
    if (trOsh.consolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки транзитов");
    downloadTransitOshWorkbook(date, trOsh.consolidated);
    showToast("Файл «Транзиты → Ош» сформирован и скачан");
  };
  const exportSever = () => {
    if (severConsolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов вкладки «Регионы»");
    downloadSeverWorkbook(date, severConsolidated);
    showToast("Файл «Регионы» сформирован и скачан");
  };

  const exportYug = () => {
    if (yugConsolidated.length === 0) return showToast("Нет данных для выгрузки — дождитесь отправки со складов Холод Юг");
    downloadHolodYugWorkbook(yDate, yugConsolidated);
    showToast("Файл Холод Юг сформирован и скачан");
  };

  const tabLabel = (id) => (id === "otl" ? "Для ОТЛ" : WAREHOUSES.find((w) => w.id === id)?.name);

  return (
    <UnlockCtx.Provider value={{ unlocks, requestUnlock }}>
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans">
      <div className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="text-xs uppercase tracking-widest text-stone-400 font-semibold">Умай Групп · РЦ</div>
            <h1 className="text-xl font-bold tracking-tight text-stone-900">Ежедневная отгрузка</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
              <Wifi size={13} className="text-emerald-500" /> Синхронизировано
            </div>
            {activeTab !== "holod_yug" && activeTab !== "wh_export" && (
              <label className="flex items-center gap-2 bg-stone-50 border border-stone-300 rounded-lg px-3 py-2">
                <span className="text-xs font-medium text-stone-500 uppercase tracking-wide">Дата</span>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-transparent text-sm font-mono font-semibold text-stone-900 outline-none" />
              </label>
            )}
          </div>
        </div>
      </div>
      <div className="bg-amber-50 border-b border-amber-200">
        <div className="max-w-6xl mx-auto px-6 py-1.5 flex items-center gap-2 text-xs text-amber-800">
          <Users size={12} />
          Открытая ссылка: без входа, данные видит и может менять любой, у кого она есть.
        </div>
      </div>

      <div className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 flex items-end gap-1 flex-wrap">
          {TABS.map((id) => {
            const sp = SPECIAL_TABS[id];
            const isOtl = id === "otl";
            const w = sp ? null : WAREHOUSES.find((x) => x.id === id);
            const a = sp ? (sp.accent ? ACCENT[sp.accent] : null) : ACCENT[w.accent];
            const active = activeTab === id;
            const sub = !sp && day[`submitted_${id}`];
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`relative flex items-center gap-2 px-4 py-3 text-sm font-semibold rounded-t-lg transition-colors ${
                  active ? "bg-stone-50 text-stone-900" : "text-stone-500 hover:text-stone-700"
                }`}
              >
                {sp ? <sp.Icon size={14} /> : <span className={`h-1.5 w-1.5 rounded-full ${sub ? a.dot : "bg-stone-300"}`} />}
                {sp ? sp.label : tabLabel(id)}
                {sub && <Lock size={12} className="text-stone-400" />}
                {active && <span className={`absolute left-0 right-0 -bottom-px h-0.5 ${isOtl || !a ? "bg-stone-800" : a.bg}`} />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6">
        {activeTab === "wh_export" ? (
          <WarehouseExportPanel />
        ) : activeTab === "returns" ? (
          <ReturnsPanel date={date} dateLabel={fmtDateRu(date)} ret={ret} />
        ) : activeTab === "zhashylcha" ? (
          <ZhashylchaPanel date={date} />
        ) : activeTab === "transit" ? (
          <div className="space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wide text-stone-500 mr-1">Куда:</span>
              {[{ id: "bk", name: "РЦ Базар-Коргон", d: trBk.day }, { id: "osh", name: "РЦ Ош", d: trOsh.day }].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTrTo(t.id)}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors ${
                    trTo === t.id ? "bg-teal-600 text-white border-teal-600" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
                  }`}
                >
                  <MapPin size={14} /> {t.name}
                </button>
              ))}
            </div>
            {trTo === "bk" ? (
              <KarakolPanel
                kDay={trBk.day} loading={trBk.loading} sub={trBkSub} onSubChange={setTrBkSub}
                duplicateOrders={trBk.duplicates}
                onCopyPrev={trBk.copyPrev} onUpdate={trBk.update} onAdd={trBk.add} onRemove={trBk.remove} onSubmit={trBk.submit} onUnlock={trBk.unlock}
                consolidated={trBk.consolidated} transfers={trBkTransfers} onExport={exportTrBk}
                date={date} dateLabel={fmtDateRu(date)}
                name="Транзиты → Базар-Коргон" point={BAZAR_KORGON_POINT}
                warehouses={TR_BK_WHS} stores={BAZAR_KORGON_STORES}
                transferPrefix="004" Icon={Send} tone="orange"
              />
            ) : (
              <KarakolPanel
                kDay={trOsh.day} loading={trOsh.loading} sub={trOshSub} onSubChange={setTrOshSub}
                duplicateOrders={trOsh.duplicates}
                onCopyPrev={trOsh.copyPrev} onUpdate={trOsh.update} onAdd={trOsh.add} onRemove={trOsh.remove} onSubmit={trOsh.submit} onUnlock={trOsh.unlock}
                consolidated={trOsh.consolidated} transfers={trOshTransfers} onExport={exportTrOsh}
                date={date} dateLabel={fmtDateRu(date)}
                name="Транзиты → Ош" point={OSH_POINT}
                warehouses={TR_OSH_WHS} stores={OSH_STORES}
                transferPrefix="005" Icon={Send} tone="emerald"
              />
            )}
          </div>
        ) : activeTab === "sever" ? (
          <SeverPanel
            date={date}
            sDay={sever.day}
            loading={sever.loading}
            sub={severSub}
            onSubChange={setSeverSub}
            whp={sever}
            consolidated={severConsolidated}
            onExport={exportSever}
            zh={{ onUpdate: severZhUpdate, onAdd: severZhAdd, onRemove: severZhRemove, onSubmit: severZhSubmit, onUnlock: severZhUnlock, onFile: severZhFile }}
          />
        ) : activeTab === "bazar_korgon" ? (
          <>
          <ShipDateBar date={bkDate} onChange={changeBkOshDate(setBkDate)} tone="orange" title="РЦ Базар-Коргон" />
          <KarakolPanel
            kDay={bk.day}
            loading={bk.loading}
            sub={bkSub}
            onSubChange={setBkSub}
            duplicateOrders={bk.duplicates}
            onUpdate={bk.update}
            onCopyPrev={bk.copyPrev}
            onAdd={bk.add}
            onRemove={bk.remove}
            onSubmit={bk.submit}
            onUnlock={bk.unlock}
            consolidated={bk.consolidated}
            transfers={bkTransfers}
            onExport={exportBk}
            date={bkDate} dateLabel={fmtDateRu(bkDate)}
            name="РЦ Базар-Коргон"
            point={BAZAR_KORGON_POINT}
            warehouses={REGION_WHS}
            stores={BAZAR_KORGON_STORES}
            transferPrefix="004"
            Icon={MapPin}
            tone="orange"
          />
          </>
        ) : activeTab === "osh" ? (
          <>
          <ShipDateBar date={oshDate} onChange={changeBkOshDate(setOshDate)} tone="emerald" title="РЦ Ош" />
          <KarakolPanel
            kDay={osh.day}
            loading={osh.loading}
            sub={oshSub}
            onSubChange={setOshSub}
            duplicateOrders={osh.duplicates}
            onUpdate={osh.update}
            onCopyPrev={osh.copyPrev}
            onAdd={osh.add}
            onRemove={osh.remove}
            onSubmit={osh.submit}
            onUnlock={osh.unlock}
            consolidated={osh.consolidated}
            transfers={oshTransfers}
            onExport={exportOsh}
            date={oshDate} dateLabel={fmtDateRu(oshDate)}
            name="РЦ Ош"
            point={OSH_POINT}
            warehouses={OSH_WHS}
            stores={OSH_STORES}
            transferPrefix="005"
            Icon={MapPin}
            tone="emerald"
          />
          </>
        ) : activeTab === "holod_yug" ? (
          <HolodYugPanel
            date={yDate}
            onDateChange={changeYugDate}
            yDay={yDay}
            loading={yLoading}
            sub={yugSub}
            onSubChange={setYugSub}
            whp={{
              duplicateOrders: yugDuplicates,
              onUpdate: updateYugWh, onAdd: addYugWh, onRemove: removeYugWh,
              onSubmit: submitYugWh, onUnlock: unlockYugWh, onCopyPrev: copyPrevYugWh,
            }}
            zh={{
              onUpdate: updateYugZh, onAdd: addYugZh, onRemove: removeYugZh,
              onSubmit: submitYugZh, onUnlock: unlockYugZh, onFile: loadYugFile,
            }}
            tr={{
              onUpdate: updateYugTr, onAdd: addYugTr, onRemove: removeYugTr,
              onSubmit: submitYugTr, onUnlock: unlockYugTr, onCopyPrev: copyPrevYugTr,
            }}
            consolidated={yugConsolidated}
            onExport={exportYug}
          />
        ) : activeTab === "karakol" ? (
          <KarakolPanel
            kDay={kDay}
            loading={kLoading}
            sub={karakolSub}
            onSubChange={setKarakolSub}
            duplicateOrders={karakolDuplicateOrders}
            onUpdate={updateKarakolRow}
            onCopyPrev={copyPrevKarakol}
            onAdd={addKarakolRow}
            onRemove={removeKarakolRow}
            onSubmit={submitKarakol}
            onUnlock={unlockKarakol}
            consolidated={karakolConsolidated}
            transfers={karakolTransfers}
            onExport={exportKarakol}
            date={date} dateLabel={fmtDateRu(date)}
          />
        ) : loadingDay ? (
          <div className="flex items-center justify-center gap-2 text-sm text-stone-400 py-24">
            <Loader2 size={16} className="animate-spin" /> Загрузка данных за {fmtDateRu(date)}…
          </div>
        ) : activeTab !== "otl" ? (
          <WarehousePanel
            wh={mainWh(WAREHOUSES.find((w) => w.id === activeTab))}
            rows={day[`rows_${activeTab}`] || []}
            submitted={day[`submitted_${activeTab}`]}
            date={date}
            onCopyPrev={() => copyPrevDay({
              subscribe: subscribeToDay, prevDate: addDaysIso(date, -1), whId: activeTab, wh: mainWh(WAREHOUSES.find((w) => w.id === activeTab)), date,
              currentRows: day[`rows_${activeTab}`] || [], patch: (fn) => patchWarehouseRows(activeTab, fn), showToast,
            })}
            duplicateOrders={duplicateOrders}
            onUpdate={(rowId, field, value) => updateRow(activeTab, rowId, field, value)}
            onPasteQty={(rowId, field, raw) => pasteQty(activeTab, rowId, field, raw)}
            onAdd={() => addRow(activeTab)}
            onRemove={(rowId) => removeRow(activeTab, rowId)}
            onSubmit={() => submitWarehouse(activeTab)}
            onUnlock={() => unlockWarehouse(activeTab)}
            dateLabel={fmtDateRu(whShipDate(WAREHOUSES.find((w) => w.id === activeTab), date))}
            stores={activeTab === "umut" ? RETURNS_STORES : activeTab === "hlebzavod" ? STORES_HLEBZAVOD : ["kkcp", "kcp", "sendvichi"].includes(activeTab) ? STORES_NO_SEVER : YUG_WAREHOUSE_IDS.includes(activeTab) ? STORES_NO_YUG : STORES_NO_KARAKOL}
          />
        ) : (
          <OtlPanel
            day={day}
            consolidated={consolidated}
            onAddVehicle={addVehicle}
            onUpdateVehicle={updateVehicle}
            onRemoveVehicle={removeVehicle}
            onExport={exportExcel}
            dateLabel={fmtDateRu(date)}
            zhStatus={zhStatus}
            karakolDay={kDay}
            yugDay={yDay}
            extraRegions={[
              { key: "bk", title: "РЦ Базар-Коргон", Icon: MapPin, accent: "orange", day: bk.day, warehouses: REGION_WHS },
              { key: "osh", title: "РЦ Ош", Icon: MapPin, accent: "emerald", day: osh.day, warehouses: OSH_WHS },
              { key: "trbk", title: "Транзиты → Базар-Коргон", Icon: Send, accent: "teal", day: trBk.day, warehouses: TR_BK_WHS },
              { key: "trosh", title: "Транзиты → Ош", Icon: Send, accent: "teal", day: trOsh.day, warehouses: TR_OSH_WHS },
              { key: "returns", title: "Возвраты", Icon: RotateCcw, accent: "rose", day: ret.day, warehouses: RETURNS_WHS },
              { key: "sever", title: "Регионы", Icon: Compass, accent: "indigo", day: sever.day, warehouses: SEVER_STATUS_WHS },
            ]}
            yugDateLabel={fmtDateRu(yDate)}
          />
        )}
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-stone-900 text-white text-sm font-medium px-4 py-3 rounded-lg shadow-lg flex items-center gap-2">
          <AlertTriangle size={14} className="text-amber-400" /> {toast}
        </div>
      )}
    </div>
    </UnlockCtx.Provider>
  );
}

// ---------------------------------------------------------------------------
// Возвраты: форма «отправитель → получатель, паллеты / роллы / коробки»
// ---------------------------------------------------------------------------
function WarehouseExportPanel() {
  const [state, setState] = useState({ status: "idle" });
  const inputRef = useRef(null);

  const onFile = async (file) => {
    if (!file) return;
    setState({ status: "loading", fileName: file.name });
    try {
      const res = parseTmsRoutes(await file.arrayBuffer());
      setState({ status: "ready", fileName: file.name, ...res });
    } catch (e) {
      setState({ status: "error", fileName: file.name, message: e?.message || "Не удалось обработать файл" });
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-lg font-bold text-stone-900">Выгрузка для складов</h2>
        <p className="text-sm text-stone-500 mt-1">
          Загрузите выгрузку маршрутов из ТМС (файл routes_….xlsx). Будет сформирован файл для складов: вкладка на каждую точку погрузки — рейс, время погрузки, магазины.
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden"
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold hover:bg-stone-700">
          <Upload size={15} /> Загрузить файл из ТМС
        </button>

        {state.status === "loading" && (
          <div className="flex items-center gap-2 text-sm text-stone-500"><Loader2 size={15} className="animate-spin" /> Обработка {state.fileName}…</div>
        )}
        {state.status === "error" && (
          <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {state.message}
          </div>
        )}
        {state.status === "ready" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 size={15} /> Файл обработан: {state.fileName}
            </div>
            <ul className="text-sm text-stone-600 divide-y divide-stone-100 border border-stone-200 rounded-lg">
              {state.points.map((p) => (
                <li key={p.name} className="flex justify-between px-3 py-1.5">
                  <span>{p.name}</span><span className="text-stone-400">{p.rows.length} рейс.</span>
                </li>
              ))}
            </ul>
            <button onClick={() => downloadWarehouseWorkbook(state.points, state.dateIso)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 text-white text-sm font-semibold hover:bg-red-800">
              <Download size={15} /> Скачать файл для складов
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReturnsPanel({ date, dateLabel, ret }) {
  const a = ACCENT.rose;
  const rows = ret.day.rows_returns || [];
  const submittedProp = Boolean(ret.day.submitted_returns);
  const { blocked, reopened, request: requestUnlock } = useSheetBlocked("Возвраты", date, "returns", submittedProp);
  const submitted = submittedProp || blocked;
  const [view, setView] = useState("form");
  const consolidated = useMemo(() => consolidateReturns(ret.day), [ret.day]);
  const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";
  const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-300";
  const qtyInput = (r, field, issues) => (
    <input
      type="text" inputMode="numeric" disabled={submitted} value={r[field] ?? ""}
      onChange={(e) => ret.update("returns", r.id, field, e.target.value)}
      placeholder="0"
      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
    />
  );
  const totalPallets = consolidated.reduce((s, r) => s + r.total, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 flex-wrap">
        {[{ id: "form", name: "Заявки" }, { id: "otl", name: "Для ОТЛ (Возвраты)" }].map((t) => (
          <button key={t.id} onClick={() => setView(t.id)}
            className={`px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${view === t.id ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"}`}>
            {t.name}
          </button>
        ))}
      </div>

      {view === "otl" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="text-sm text-stone-600">Возвраты на {dateLabel}: {consolidated.length} заказов, {Math.round(totalPallets * 100) / 100} паллет. {submittedProp ? "" : "Данные ещё не отправлены."}</div>
            <button
              disabled={consolidated.length === 0}
              onClick={() => downloadReturnsWorkbook(date, consolidated, RETURNS_STORES)}
              className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:bg-stone-300 text-white text-sm font-semibold rounded-lg px-4 py-2.5"
            >
              <Download size={15} /> Скачать Excel (Возвраты)
            </button>
          </div>
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Заказ №</th>
                  <th className="text-left font-semibold px-4 py-3">Отправитель (точка отгрузки)</th>
                  <th className="text-left font-semibold px-4 py-3">Получатель (точка доставки)</th>
                  <th className="text-right font-semibold px-4 py-3">Паллеты</th>
                  <th className="text-right font-semibold px-4 py-3">Роллы</th>
                  <th className="text-right font-semibold px-4 py-3">Коробки</th>
                  <th className="text-right font-semibold px-4 py-3">Итого, паллет</th>
                  <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
                </tr>
              </thead>
              <tbody>
                {consolidated.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-stone-400">Нет отправленных возвратов на {dateLabel}</td></tr>
                )}
                {consolidated.map((r) => (
                  <tr key={r.id} className="border-t border-stone-100">
                    <td className="px-4 py-2 font-mono text-xs">{r.order}</td>
                    <td className="px-4 py-2">{r.sender}</td>
                    <td className="px-4 py-2">{r.receiver}</td>
                    <td className="px-4 py-2 text-right font-mono">{r.pallets}</td>
                    <td className="px-4 py-2 text-right font-mono">{r.rolls}</td>
                    <td className="px-4 py-2 text-right font-mono">{r.boxes}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold">{r.total}</td>
                    <td className="px-4 py-2 text-right font-mono">{r.weight}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${a.text} mb-1`}>
                <span className={`h-2 w-2 rounded-full ${a.dot}`} /> Возвраты
              </div>
              <p className="text-sm text-stone-500">
                Возвраты на {dateLabel}: выберите отправителя и получателя, укажите паллеты, роллы и коробки. Номер заказа присваивается автоматически. Подача — накануне до {SUBMIT_DEADLINE_LABEL}.
                Отправка в транспортный отдел — только кнопкой внизу.
              </p>
            </div>
            {!submitted && (
              <button onClick={() => ret.copyPrev("returns")} className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-stone-700 bg-white border border-stone-300 hover:border-stone-500 rounded-lg px-3 py-2">
                <CopyPlus size={14} /> Перенести заказы с прошлого дня
              </button>
            )}
          </div>

          {blocked && (
            <div className="flex items-center gap-2 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg px-4 py-3 text-sm font-semibold">
              <Lock size={15} /> Заблокировано (данные не поданы вовремя). Подача на {dateLabel} закрывалась накануне в {SUBMIT_DEADLINE_LABEL}.
              <button onClick={requestUnlock} className="ml-auto text-xs font-semibold underline underline-offset-2 whitespace-nowrap">Разрешить подачу (ОТЛ)</button>
            </div>
          )}
          {reopened && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg px-4 py-3 text-sm">
              <Lock size={15} /> Подача на {dateLabel} открыта ОТЛ по запросу — отправьте данные в транспортный отдел.
            </div>
          )}
          {submittedProp && (
            <div className="flex items-center justify-between gap-3 bg-stone-100 border border-stone-300 rounded-lg px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-stone-700">
                <Lock size={15} className="text-stone-500" /> Данные за {dateLabel} отправлены в транспортный отдел. Редактирование заблокировано.
              </div>
              <button onClick={() => ret.unlock("returns")} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900">Вернуть на редактирование</button>
            </div>
          )}

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="text-left font-semibold px-3 py-3 w-8">#</th>
                  <th className="text-left font-semibold px-3 py-3 w-40">Заказ №</th>
                  <th className="text-left font-semibold px-3 py-3">Отправитель</th>
                  <th className="text-left font-semibold px-3 py-3">Получатель</th>
                  <th className="text-left font-semibold px-3 py-3 w-24">Паллеты</th>
                  <th className="text-left font-semibold px-3 py-3 w-24">Роллы</th>
                  <th className="text-left font-semibold px-3 py-3 w-24">Коробки</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const issues = returnsIssues(r);
                  return (
                    <tr key={r.id} className="border-t border-stone-100 align-top">
                      <td className="px-3 py-2 text-xs text-stone-400 font-mono">{i + 1}</td>
                      <td className="px-3 py-2">
                        <input type="text" disabled value={r.order || ""} placeholder="авто" className="w-full font-mono text-xs rounded-md border border-stone-200 bg-stone-100 text-stone-500 px-2 py-1.5" />
                      </td>
                      <td className="px-3 py-2">
                        <StoreSelect value={r.store} stores={RETURNS_STORES} disabled={submitted} hasError={issues.missingSender || issues.same}
                          onChange={(v) => ret.update("returns", r.id, "store", v)} />
                        {issues.same && <div className="text-xs text-rose-600 mt-1">Отправитель и получатель совпадают</div>}
                      </td>
                      <td className="px-3 py-2">
                        <StoreSelect value={r.receiver || ""} stores={RETURNS_STORES} disabled={submitted} hasError={issues.missingReceiver || issues.same}
                          onChange={(v) => ret.update("returns", r.id, "receiver", v)} />
                      </td>
                      <td className="px-3 py-2">{qtyInput(r, "pallets", issues)}</td>
                      <td className="px-3 py-2">{qtyInput(r, "rolls", issues)}</td>
                      <td className="px-3 py-2">
                        {qtyInput(r, "boxes", issues)}
                        {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите количество</div>}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {!submitted && (
                          <button onClick={() => ret.remove("returns", r.id)} className="p-1.5 text-stone-300 hover:text-rose-600" title="Удалить строку"><Trash2 size={15} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!submitted && (
              <button onClick={() => ret.add("returns")} className="w-full flex items-center justify-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900 border-t border-stone-100 py-3">
                <Plus size={15} /> Добавить заказ
              </button>
            )}
          </div>

          {!submitted && (
            <div className="flex justify-end">
              <button onClick={() => ret.submit("returns")} className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg px-5 py-3">
                <Send size={15} /> Отправить в транспортный отдел
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Вкладка склада
// ---------------------------------------------------------------------------

function WarehousePanel({ wh, rows, submitted: submittedProp, date, scope, onCopyPrev, duplicateOrders, onUpdate, onPasteQty, onAdd, onRemove, onSubmit, onUnlock, dateLabel, prefix = "Склад", stores }) {
  const a = ACCENT[wh.accent];
  // blocked — срок подачи прошёл (лист закрыт для ввода, снять блокировку нельзя)
  const { blocked, reopened, request: requestUnlock } = useSheetBlocked(scope || prefix, date, wh.id, submittedProp);
  const submitted = submittedProp || blocked;
  const requiresWeight = Boolean(wh.requiresWeight);
  const requiresCategory = Boolean(wh.perOrderCategory);
  const qtyMode = wh.qtyMode || "default";
  const byCat = Boolean(wh.storeDupByCategory);
  const duplicateStores = useMemo(() => findDuplicateStores(rows, byCat), [rows, byCat]);

  const qtyDescription =
    qtyMode === "euroAmerican" ? "количество евро- и американских паллет" :
    qtyMode === "palletsBoxes" ? "количество паллет и коробок" :
    qtyMode === "boxes" ? "количество коробок" :
    qtyMode === "pallets" ? "количество паллет" :
    qtyMode === "palletsAmericanBoxes" ? "количество паллет, американцев и коробок" :
    "количество паллет и роллкейджей";

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${a.text} mb-1`}>
            <span className={`h-2 w-2 rounded-full ${a.dot}`} /> {prefix} · {wh.name}
          </div>
          <p className="text-sm text-stone-500">
            {wh.autoOrderCode ? "Номер заказа присваивается автоматически" : "Заказ №"}, {qtyDescription}{requiresWeight ? ", вес" : ""}{requiresCategory ? ", товарная категория" : ""} на {dateLabel}. Магазин выбирается из списка (можно искать по номеру или названию).
            {(qtyMode === "palletsBoxes" || qtyMode === "palletsAmericanBoxes" || qtyMode === "boxes") && ` Коробки пересчитываются в паллеты автоматически (${wh.boxesHalfPallet ? "до 15 шт — 0,5 паллеты, 16–30 — целая паллета" : "до 20 шт — 0,5 паллеты, 20–40 — целая паллета"} и так далее).`}
            {qtyMode === "palletsAmericanBoxes" && " Вес считается автоматически, вручную вводить не нужно."}
          </p>
        </div>
        {onCopyPrev && !submitted && (
          <button onClick={onCopyPrev} className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-stone-700 bg-white border border-stone-300 hover:border-stone-500 rounded-lg px-3 py-2">
            <CopyPlus size={14} /> Перенести заказы с прошлого дня
          </button>
        )}
      </div>

      {blocked && (
        <div className="mb-4 flex items-center gap-2 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg px-4 py-3 text-sm font-semibold">
          <Lock size={15} /> Заблокировано (данные не поданы вовремя). Подача на {dateLabel} закрывалась накануне в {SUBMIT_DEADLINE_LABEL}.
          <button onClick={requestUnlock} className="ml-auto text-xs font-semibold underline underline-offset-2 whitespace-nowrap">Разрешить подачу (ОТЛ)</button>
        </div>
      )}
      {reopened && (
        <div className="mb-4 flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg px-4 py-3 text-sm">
          <Lock size={15} /> Подача на {dateLabel} открыта ОТЛ по запросу — отправьте данные в транспортный отдел.
        </div>
      )}
      {submittedProp && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-stone-100 border border-stone-300 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-stone-700">
            <Lock size={15} className="text-stone-500" /> Данные за {dateLabel} отправлены в транспортный отдел. Редактирование заблокировано.
          </div>
          <button onClick={onUnlock} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900 whitespace-nowrap">
            Вернуть на редактирование
          </button>
        </div>
      )}
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
              <th className="text-left font-semibold px-4 py-3 w-10">#</th>
              <th className="text-left font-semibold px-4 py-3 w-40">Заказ №</th>
              <th className="text-left font-semibold px-4 py-3">Магазин</th>
              {qtyMode === "euroAmerican" && (
                <>
                  <th className="text-left font-semibold px-4 py-3 w-32">Евро</th>
                  <th className="text-left font-semibold px-4 py-3 w-32">Американцы</th>
                </>
              )}
              {qtyMode === "boxes" && <th className="text-left font-semibold px-4 py-3 w-32">Коробки</th>}
              {qtyMode === "palletsBoxes" && (
                <>
                  <th className="text-left font-semibold px-4 py-3 w-32">Паллеты</th>
                  <th className="text-left font-semibold px-4 py-3 w-32">Коробки</th>
                </>
              )}
              {qtyMode === "palletsAmericanBoxes" && (
                <>
                  <th className="text-left font-semibold px-4 py-3 w-28">Паллеты</th>
                  <th className="text-left font-semibold px-4 py-3 w-28">Американцы</th>
                  <th className="text-left font-semibold px-4 py-3 w-28">Коробки</th>
                </>
              )}
              {qtyMode === "pallets" && <th className="text-left font-semibold px-4 py-3 w-32">Паллеты</th>}
              {qtyMode === "default" && (
                <>
                  <th className="text-left font-semibold px-4 py-3 w-32">Паллеты</th>
                  <th className="text-left font-semibold px-4 py-3 w-32">Роллы</th>
                </>
              )}
              {requiresWeight && <th className="text-left font-semibold px-4 py-3 w-32">Вес, кг</th>}
              {requiresCategory && <th className="text-left font-semibold px-4 py-3 w-40">Товарная категория</th>}
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isDupe = r.order.trim() && duplicateOrders.has(r.order.trim().toLowerCase());
              const isDupeStore = r.store && duplicateStores.has(storeDupKey(r, byCat));
              const issues = rowIssues(r, requiresWeight, qtyMode, requiresCategory);
              const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-400";
              const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";
              return (
                <tr key={r.id} className="border-t border-stone-100 align-top">
                  <td className="px-4 py-2 text-stone-400 font-mono text-xs pt-2.5">{i + 1}</td>
                  <td className="px-4 py-2">
                    <input
                      type="text" disabled={submitted || Boolean(wh.autoOrderCode)} value={r.order}
                      onChange={(e) => onUpdate(r.id, "order", e.target.value)}
                      placeholder={wh.autoOrderCode ? "авто" : "напр. 100234"}
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${isDupe || issues.missingOrder ? errBorder : okBorder}`}
                    />
                    {isDupe && <div className="text-xs text-rose-600 mt-1">Номер дублируется</div>}
                    {!isDupe && issues.missingOrder && <div className="text-xs text-rose-600 mt-1">Укажите номер заказа</div>}
                  </td>
                  <td className="px-4 py-2">
                    <StoreSelect
                      disabled={submitted} value={r.store} stores={stores}
                      onChange={(v) => onUpdate(r.id, "store", v)}
                      hasError={Boolean(issues.missingStore || isDupeStore)}
                    />
                    {issues.missingStore && <div className="text-xs text-rose-600 mt-1">Выберите магазин</div>}
                    {!issues.missingStore && isDupeStore && <div className="text-xs text-rose-600 mt-1">На этот магазин уже есть заказ в списке — проверьте дубли</div>}
                  </td>
                  {qtyMode === "euroAmerican" && (
                    <>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.euro}
                          onChange={(e) => onUpdate(r.id, "euro", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "euro", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.american}
                          onChange={(e) => onUpdate(r.id, "american", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "american", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                        {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите евро или американец</div>}
                      </td>
                    </>
                  )}
                  {qtyMode === "boxes" && (
                    <td className="px-4 py-2">
                      <input
                        type="text" inputMode="numeric" disabled={submitted} value={r.boxes}
                        onChange={(e) => onUpdate(r.id, "boxes", e.target.value)}
                        onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "boxes", e.clipboardData.getData("text")); }}
                        placeholder="0"
                        className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                      />
                      {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите коробки</div>}
                    </td>
                  )}
                  {qtyMode === "palletsBoxes" && (
                    <>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.pallets}
                          onChange={(e) => onUpdate(r.id, "pallets", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "pallets", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.boxes}
                          onChange={(e) => onUpdate(r.id, "boxes", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "boxes", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                        {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите паллеты или коробки</div>}
                      </td>
                    </>
                  )}
                  {qtyMode === "palletsAmericanBoxes" && (
                    <>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.pallets}
                          onChange={(e) => onUpdate(r.id, "pallets", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "pallets", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.american}
                          onChange={(e) => onUpdate(r.id, "american", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "american", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.boxes}
                          onChange={(e) => onUpdate(r.id, "boxes", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "boxes", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                        {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите паллеты, американцев или коробки</div>}
                      </td>
                    </>
                  )}
                  {qtyMode === "pallets" && (
                    <td className="px-4 py-2">
                      <input
                        type="text" inputMode="numeric" disabled={submitted} value={r.pallets}
                        onChange={(e) => onUpdate(r.id, "pallets", e.target.value)}
                        onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "pallets", e.clipboardData.getData("text")); }}
                        placeholder="0"
                        className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                      />
                      {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите паллеты</div>}
                    </td>
                  )}
                  {qtyMode === "default" && (
                    <>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.pallets}
                          onChange={(e) => onUpdate(r.id, "pallets", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "pallets", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text" inputMode="numeric" disabled={submitted} value={r.rolls}
                          onChange={(e) => onUpdate(r.id, "rolls", e.target.value)}
                          onPaste={(e) => { e.preventDefault(); onPasteQty(r.id, "rolls", e.clipboardData.getData("text")); }}
                          placeholder="0"
                          className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                        />
                        {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите паллеты или роллы</div>}
                      </td>
                    </>
                  )}
                  {requiresWeight && (
                    <td className="px-4 py-2">
                      <input
                        type="text" inputMode="decimal" disabled={submitted} value={r.weight}
                        onChange={(e) => onUpdate(r.id, "weight", e.target.value)}
                        placeholder="0"
                        className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingWeight ? errBorder : okBorder}`}
                      />
                      {issues.missingWeight && <div className="text-xs text-rose-600 mt-1">Укажите вес</div>}
                    </td>
                  )}
                  {requiresCategory && (
                    <td className="px-4 py-2">
                      <select
                        disabled={submitted} value={r.category}
                        onChange={(e) => onUpdate(r.id, "category", e.target.value)}
                        className={`w-full text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 bg-white ${issues.missingCategory ? errBorder : okBorder}`}
                      >
                        <option value="">— выбрать категорию —</option>
                        {(wh.categories || CATEGORY_OPTIONS).map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      {issues.missingCategory && <div className="text-xs text-rose-600 mt-1">Укажите категорию</div>}
                    </td>
                  )}
                  <td className="px-4 py-2 text-center">
                    {!submitted && (
                      <button onClick={() => onRemove(r.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!submitted && (
          <button onClick={onAdd} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить заказ
          </button>
        )}
      </div>

      {!submitted && (
        <div className="flex justify-end mt-4">
          <button onClick={onSubmit} className={`flex items-center gap-2 ${a.bg} text-white text-sm font-semibold px-5 py-2.5 rounded-lg hover:opacity-90 transition-opacity shadow-sm`}>
            <Send size={15} /> Отправить в транспортный отдел
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Вкладка ОТЛ
// ---------------------------------------------------------------------------

// Переиспользуется и для Каракола: warehouses = склады Каракола, showTransport = false
// (раздела «Транспорт» там нет), transfers — предпросмотр перемещений РЦ → РЦ Каракол.
function OtlPanel({
  day, consolidated, onAddVehicle, onUpdateVehicle, onRemoveVehicle, onExport, dateLabel, zhStatus,
  karakolDay = null, yugDay = null, yugDateLabel = "", warehouses = WAREHOUSES, showTransport = true, transfers = null, titlePrefix = "",
  transferPoint = KARAKOL_POINT, transferPrefix = "003", extraRegions = [],
}) {
  const totalPallets = consolidated.reduce((s, r) => s + r.total, 0);
  const totalWeight = consolidated.reduce((s, r) => s + r.weight, 0);
  const [editingCapacity, setEditingCapacity] = useState({});
  const toggleEditCapacity = (id) => setEditingCapacity((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-8">
      <div className="bg-white border border-stone-200 rounded-xl px-4 py-3 flex items-center gap-6 flex-wrap">
        <span className="text-xs font-bold uppercase tracking-wide text-stone-400">{titlePrefix ? `Статус складов · ${titlePrefix}` : "Статус складов"}</span>
        {warehouses.map((w) => {
          const sub = day[`submitted_${w.id}`];
          const a = ACCENT[w.accent];
          return (
            <div key={w.id} className="flex items-center gap-1.5 text-sm font-medium">
              {sub ? <CheckCircle2 size={15} className={a.text} /> : <Circle size={15} className="text-stone-300" />}
              <span className={sub ? "text-stone-900" : "text-stone-400"}>{w.name}</span>
              <span className={`text-xs ${sub ? a.text : "text-stone-400"}`}>{sub ? "отправлено" : "ожидание"}</span>
            </div>
          );
        })}
        {zhStatus !== undefined && (
          <div className="flex items-center gap-6 flex-wrap border-l border-stone-200 pl-6">
            {[{ id: "milk", name: "РЦ Жашылча · Молоко", sub: zhStatus.milk }, { id: "sof", name: "РЦ Жашылча · СОФ", sub: zhStatus.sof }].map((w) => (
              <div key={w.id} className="flex items-center gap-1.5 text-sm font-medium">
                {w.sub ? <CheckCircle2 size={15} className="text-cyan-700" /> : <Circle size={15} className="text-stone-300" />}
                <span className={w.sub ? "text-stone-900" : "text-stone-400"}>{w.name}</span>
                <span className={`text-xs ${w.sub ? "text-cyan-700" : "text-stone-400"}`}>{w.sub ? "отправлено" : "ожидание"}</span>
              </div>
            ))}
          </div>
        )}
        {karakolDay && (
          <div className="w-full flex items-center gap-6 flex-wrap border-t border-stone-100 pt-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-fuchsia-700">
              <Mountain size={13} /> Каракол
            </span>
            {KARAKOL_WAREHOUSES.map((w) => {
              const sub = karakolDay[`submitted_${w.id}`];
              return (
                <div key={w.id} className="flex items-center gap-1.5 text-sm font-medium">
                  {sub ? <CheckCircle2 size={15} className="text-fuchsia-700" /> : <Circle size={15} className="text-stone-300" />}
                  <span className={sub ? "text-stone-900" : "text-stone-400"}>{w.name}</span>
                  <span className={`text-xs ${sub ? "text-fuchsia-700" : "text-stone-400"}`}>{sub ? "отправлено" : "ожидание"}</span>
                </div>
              );
            })}
          </div>
        )}
        {extraRegions.map((rg) => {
          const ac = ACCENT[rg.accent];
          return (
            <div key={rg.key} className="w-full flex items-center gap-6 flex-wrap border-t border-stone-100 pt-3">
              <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${ac.text}`}>
                <rg.Icon size={13} /> {rg.title}
              </span>
              {rg.warehouses.map((w) => {
                const sub = rg.day[`submitted_${w.id}`];
                return (
                  <div key={w.id} className="flex items-center gap-1.5 text-sm font-medium">
                    {sub ? <CheckCircle2 size={15} className={ac.text} /> : <Circle size={15} className="text-stone-300" />}
                    <span className={sub ? "text-stone-900" : "text-stone-400"}>{w.name}</span>
                    <span className={`text-xs ${sub ? ac.text : "text-stone-400"}`}>{sub ? "отправлено" : "ожидание"}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
        {yugDay && (
          <div className="w-full flex items-center gap-6 flex-wrap border-t border-stone-100 pt-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-700">
              <Snowflake size={13} /> Холод Юг · отгрузка {yugDateLabel}
            </span>
            {YUG_STATUS_WHS.map((w) => {
              const sub = yugDay[`submitted_${w.id}`];
              return (
                <div key={w.id} className="flex items-center gap-1.5 text-sm font-medium">
                  {sub ? <CheckCircle2 size={15} className="text-sky-700" /> : <Circle size={15} className="text-stone-300" />}
                  <span className={sub ? "text-stone-900" : "text-stone-400"}>{w.name}</span>
                  <span className={`text-xs ${sub ? "text-sky-700" : "text-stone-400"}`}>{sub ? "отправлено" : "ожидание"}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500">
              {titlePrefix ? `${titlePrefix} · ` : ""}Консолидировано на {dateLabel} · {consolidated.length} заказ(ов)
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Итого: паллеты + роллкейджи × {COEFFICIENT} (Садыгалиева-сыпучка — евро + американцы × {EURO_AMERICAN_COEF}; Заморозка/Хлебзавод/ККЦП — паллеты + коробки по ступеням 20/40) ·
              разгрузка: {PALLET_UNLOAD_SEC} с/паллету ({`Садыгалиева-сыпучка — 600`}), {POINT_UNLOAD_SEC} с/точку (фиксировано) ·
              вес: Садыгалиева-сыпучка — как указал склад, остальные — паллето-эквивалент × {PALLET_KG} кг
            </p>
          </div>
          <button onClick={onExport} className="flex items-center gap-2 bg-stone-900 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-stone-700 transition-colors">
            <Download size={15} /> Скачать в Excel
          </button>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                <th className="text-left font-semibold px-4 py-3">Заказ №</th>
                <th className="text-left font-semibold px-4 py-3">Склад</th>
                <th className="text-left font-semibold px-4 py-3">Магазин</th>
                <th className="text-right font-semibold px-4 py-3">Паллеты</th>
                <th className="text-right font-semibold px-4 py-3">Роллы</th>
                <th className="text-right font-semibold px-4 py-3">Евро</th>
                <th className="text-right font-semibold px-4 py-3">Американцы</th>
                <th className="text-right font-semibold px-4 py-3">Коробки</th>
                <th className="text-right font-semibold px-4 py-3">Итого</th>
                <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
              </tr>
            </thead>
            <tbody>
              {consolidated.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-stone-400">
                    Пока нет отправленных данных. Ждём кнопку «Отправить в транспортный отдел» на складах.
                  </td>
                </tr>
              ) : (
                consolidated.map((r) => {
                  const a = ACCENT[r.accent];
                  return (
                    <tr key={r.id} className="border-t border-stone-100">
                      <td className="px-4 py-2 font-mono">{r.order}</td>
                      <td className="px-4 py-2">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${a.text}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${a.dot}`} /> {r.warehouse}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-stone-700">{r.store}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.pallets ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.rolls ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.euro ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.american ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.boxes ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold text-stone-900">{r.total}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{r.weight}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {consolidated.length > 0 && (
              <tfoot>
                <tr className="border-t border-stone-200 bg-stone-50">
                  <td colSpan={8} className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-stone-500">Итого</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(totalPallets * 100) / 100}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(totalWeight * 100) / 100}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {transfers && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500 mb-1">
            Перемещения РЦ → {transferPoint} · {transfers.length} шт.
          </h2>
          <p className="text-xs text-stone-400 mb-3">
            Добавляются в выгрузку автоматически — по одному на склад с отправленными заказами. Номер: {transferPrefix} + ддммгггг + номер склада
            ({warehouses.map((w, i) => `${w.name} ${i + 1}`).join(", ")}). Кол-во ГМ — сумма «Итого» склада, вес — сумма весов.
          </p>
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                  <th className="text-left font-semibold px-4 py-3">Номер</th>
                  <th className="text-left font-semibold px-4 py-3">Откуда</th>
                  <th className="text-left font-semibold px-4 py-3">Куда</th>
                  <th className="text-right font-semibold px-4 py-3">Заказов</th>
                  <th className="text-right font-semibold px-4 py-3">Кол-во ГМ</th>
                  <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
                  <th className="text-left font-semibold px-4 py-3">Группа</th>
                </tr>
              </thead>
              <tbody>
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-stone-400">
                      Пока ни один склад не отправил заказы — перемещения не создаются.
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => (
                    <tr key={t.whId} className="border-t border-stone-100">
                      <td className="px-4 py-2 font-mono">{t.order}</td>
                      <td className="px-4 py-2 text-stone-700">{t.shipPoint}</td>
                      <td className="px-4 py-2 text-stone-700">{t.store}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{t.ordersCount}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold text-stone-900">{t.total}</td>
                      <td className="px-4 py-2 text-right font-mono text-stone-600">{t.weight}</td>
                      <td className="px-4 py-2 text-stone-600">{t.group}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showTransport && (
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500">Транспорт на {dateLabel}</h2>
          <span className="text-xs text-stone-400">Список преднастроен из мастер-файла ТМС · готовность подтверждается каждый день заново</span>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                <th className="text-left font-semibold px-4 py-3 w-32">Госномер</th>
                <th className="text-left font-semibold px-4 py-3 w-44">Точка старта</th>
                <th className="text-right font-semibold px-4 py-3 w-28">Вместимость, палл.</th>
                <th className="text-right font-semibold px-4 py-3 w-32">Грузопод-ть, т</th>
                <th className="text-left font-semibold px-4 py-3 w-24">ГБ</th>
                <th className="text-right font-semibold px-4 py-3 w-32">Точек доставки</th>
                <th className="text-left font-semibold px-4 py-3 w-28">Погрузка с</th>
                <th className="text-left font-semibold px-4 py-3 w-36">Готов на завтра</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody>
              {(day.vehicles || []).filter((v) => v.carrier !== "ТК").map((v) => (
                <tr key={v.id} className="border-t border-stone-100">
                  <td className="px-4 py-2">
                    <input type="text" disabled={!v.custom} value={v.plate} onChange={(e) => onUpdateVehicle(v.id, "plate", e.target.value)} placeholder="Госномер" className="w-full font-mono text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400" />
                  </td>
                  <td className="px-4 py-2">
                    <select
                      value={v.start || ""}
                      onChange={(e) => onUpdateVehicle(v.id, "start", e.target.value)}
                      className="w-full text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 bg-white"
                    >
                      <option value="">— выбрать точку —</option>
                      {START_POINT_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center justify-end gap-1.5">
                      {editingCapacity[v.id] ? (
                        <>
                          <input
                            type="text" inputMode="numeric" autoFocus value={v.pallets}
                            onChange={(e) => onUpdateVehicle(v.id, "pallets", sanitizeQty(e.target.value))}
                            onBlur={() => toggleEditCapacity(v.id)}
                            onKeyDown={(e) => e.key === "Enter" && toggleEditCapacity(v.id)}
                            className="w-16 font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1 outline-none focus:ring-2 focus:ring-stone-400"
                          />
                          <button onClick={() => toggleEditCapacity(v.id)} className="text-emerald-600 hover:text-emerald-800">
                            <Check size={14} />
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="font-mono text-stone-600">{v.pallets || "—"}</span>
                          <button onClick={() => toggleEditCapacity(v.id)} className="text-stone-300 hover:text-stone-600 transition-colors">
                            <Pencil size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="numeric" value={v.tons}
                      onChange={(e) => onUpdateVehicle(v.id, "tons", sanitizeQty(e.target.value))}
                      placeholder="0"
                      className="w-full font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => onUpdateVehicle(v.id, "gb", !v.gb)}
                      className={`flex items-center gap-2 text-sm font-semibold px-3 py-1.5 rounded-full transition-colors ${v.gb ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-400"}`}
                    >
                      {v.gb ? <CheckCircle2 size={14} /> : <Circle size={14} />} {v.gb ? "Есть" : "Нет"}
                    </button>
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="numeric" value={v.maxPoints}
                      onChange={(e) => onUpdateVehicle(v.id, "maxPoints", sanitizeQty(e.target.value))}
                      placeholder="0"
                      className="w-full font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <select
                      value={v.from || "08:00"}
                      onChange={(e) => onUpdateVehicle(v.id, "from", e.target.value)}
                      className="w-full text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 bg-white"
                    >
                      {LOAD_TIME_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => onUpdateVehicle(v.id, "ready", !v.ready)}
                      className={`flex items-center gap-2 text-sm font-semibold px-3 py-1.5 rounded-full transition-colors ${v.ready ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-400"}`}
                    >
                      {v.ready ? <CheckCircle2 size={14} /> : <Circle size={14} />} {v.ready ? "Готов" : "Не готов"}
                    </button>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <button onClick={() => onRemoveVehicle(v.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={onAddVehicle} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить ТС
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Каракол: одна вкладка с подвкладками (4 склада + «Для ОТЛ (Каракол)»).
// Формы, коэффициенты, время разгрузки и товарные группы — как у основных
// складов; данные в отдельной коллекции; раздела «Транспорт» нет.
// ---------------------------------------------------------------------------

function KarakolPanel({
  kDay, loading, sub, onSubChange, duplicateOrders,
  onUpdate, onAdd, onRemove, onSubmit, onUnlock, onCopyPrev,
  consolidated, transfers, onExport, dateLabel, date,
  name = "Каракол", point = KARAKOL_POINT, warehouses = KARAKOL_WHS, stores = KARAKOL_STORES,
  transferPrefix = "003", Icon = Mountain, tone = "fuchsia",
}) {
  const wh = warehouses.find((w) => w.id === sub);
  const BANNER = {
    fuchsia: "bg-fuchsia-50 border-fuchsia-200 text-fuchsia-800",
    orange: "bg-orange-50 border-orange-200 text-orange-800",
    emerald: "bg-emerald-50 border-emerald-200 text-emerald-800",
  }[tone];

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl px-4 py-3 flex items-center gap-2 text-xs ${BANNER}`}>
        <Icon size={14} />
        {name}: заказы магазинов региона на {dateLabel}. Отдельные данные, отдельная выгрузка (только лист Orders, точка отгрузки — {point}).
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {warehouses.map((w) => {
          const a = ACCENT[w.accent];
          const active = sub === w.id;
          const submitted = kDay[`submitted_${w.id}`];
          return (
            <button
              key={w.id}
              onClick={() => onSubChange(w.id)}
              className={`flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${
                active ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${submitted ? a.dot : "bg-stone-300"}`} />
              {w.name}
              {submitted && <Lock size={12} className={active ? "text-stone-300" : "text-stone-400"} />}
            </button>
          );
        })}
        <button
          onClick={() => onSubChange("otl")}
          className={`flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${
            sub === "otl" ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
          }`}
        >
          <Truck size={14} /> Для ОТЛ ({name})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-stone-400 py-24">
          <Loader2 size={16} className="animate-spin" /> Загрузка данных ({name}) за {dateLabel}…
        </div>
      ) : sub === "otl" ? (
        <OtlPanel
          day={kDay}
          consolidated={consolidated}
          onExport={onExport}
          dateLabel={dateLabel}
          warehouses={warehouses}
          showTransport={false}
          transfers={transfers}
          titlePrefix={name}
          transferPoint={point}
          transferPrefix={transferPrefix}
        />
      ) : (
        <WarehousePanel
          key={`${name}_${sub}`}
          wh={wh}
          prefix={name}
          stores={stores}
          rows={kDay[`rows_${sub}`] || []}
          submitted={kDay[`submitted_${sub}`]}
          date={date}
          onCopyPrev={onCopyPrev ? () => onCopyPrev(sub) : undefined}
          duplicateOrders={duplicateOrders}
          onUpdate={(rowId, field, value) => onUpdate(sub, rowId, field, value)}
          onPasteQty={(rowId, field, raw) => onUpdate(sub, rowId, field, sanitizeQty(raw))}
          onAdd={() => onAdd(sub)}
          onRemove={(rowId) => onRemove(sub, rowId)}
          onSubmit={() => onSubmit(sub)}
          onUnlock={() => onUnlock(sub)}
          dateLabel={dateLabel}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// РЦ Жашылча — отдельный контур: две формы заказов (СОФ и Молоко, день и ночь
// вместе), общие ТС, одна общая выгрузка, всегда на сегодняшнюю дату
// (заказы подаются день в день)
// ---------------------------------------------------------------------------

const ZH_SHIP_POINT = "РЦ Жашылча";
const ZH_GROUP = "Охлажденка";
const ZH_DISPLAY_NAME = "РЦ Жашылча";
const ZH_START_OPTIONS = ["РЦ Жашылча", "Центральный офис", "РЦ Пригородное", "РЦ Ак-Орго", "РЦ РМ и ПТО", "РЦ Садыгалиева - сыпучка", "РЦ Садыгалиева - заморозка"];
// машины работают и днём, и ночью — шкала времени погрузки на весь день
const ZH_LOAD_TIME_OPTIONS = Array.from({ length: 16 }, (_, i) => `${String(8 + i).padStart(2, "0")}:00`);

// две формы заказов: «Молоко» (файл 1С + ручные строки, есть выгрузка для ОТЛ)
// и «СОФ» (ручной ввод, без выгрузки). Список на дату D подаётся до 11:00 дня D —
// доставка с 18:00 дня D до 18:00 дня D+1; дата доставки в Excel = дата списка.
const ZH_CUTOFF_HOUR = 11;
const ZH_FORMS = [
  { id: "milk", name: "Молоко", rowsKey: "rows_milk", submittedKey: "submitted_milk" },
  { id: "sof", name: "СОФ", rowsKey: "rows_sof", submittedKey: "submitted_sof" },
];
const emptyZhDay = () => ({
  rows_milk: [makeEmptyYugRow()], submitted_milk: false,
  rows_sof: [makeEmptyRow()], submitted_sof: false,
  vehicles: [],
});

// блок ввода заказов одной формы (СОФ или Молоко)
// СОФ (основная РЦ Жашылча): только № заказа, магазин и вес
const sofIssues = (r) => {
  const hasData = Boolean(String(r.order || "").trim() || r.store || r.weight);
  if (!hasData) return { hasData: false, missingOrder: false, missingStore: false, missingWeight: false, incomplete: false };
  const missingOrder = !String(r.order || "").trim();
  const missingStore = !r.store;
  const missingWeight = !(parseFloat(r.weight) > 0);
  return { hasData: true, missingOrder, missingStore, missingWeight, incomplete: missingOrder || missingStore || missingWeight };
};

function ZhOrdersBlock({ title, rows, submitted, canEdit, duplicateOrders, onUpdate, onAdd, onRemove, onSubmit, onUnlock, dateLabel }) {
  const duplicateStores = useMemo(() => findDuplicateStores(rows), [rows]);
  const locked = !canEdit || submitted;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-cyan-700 mb-1">
            <span className="h-2 w-2 rounded-full bg-cyan-500" /> Склад · {ZH_DISPLAY_NAME} · {title}
          </div>
          <p className="text-sm text-stone-500">
            Заказ №, магазин и вес на {dateLabel}. Магазин выбирается из списка (можно искать по номеру или названию).
          </p>
        </div>
      </div>

      {submitted && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-stone-100 border border-stone-300 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-stone-700">
            <Lock size={15} className="text-stone-500" /> Данные за {dateLabel} отправлены в транспортный отдел. Редактирование заблокировано.
          </div>
          {canEdit && (
            <button onClick={onUnlock} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900 whitespace-nowrap">
              Вернуть на редактирование
            </button>
          )}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
              <th className="text-left font-semibold px-4 py-3 w-10">#</th>
              <th className="text-left font-semibold px-4 py-3 w-40">Заказ №</th>
              <th className="text-left font-semibold px-4 py-3">Магазин</th>
              <th className="text-left font-semibold px-4 py-3 w-28">Вес, кг</th>
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isDupe = r.order.trim() && duplicateOrders.has(r.order.trim().toLowerCase());
              const isDupeStore = r.store && duplicateStores.has(r.store.trim().toLowerCase());
              const issues = sofIssues(r);
              const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-400";
              const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";
              return (
                <tr key={r.id} className="border-t border-stone-100 align-top">
                  <td className="px-4 py-2 text-stone-400 font-mono text-xs pt-2.5">{i + 1}</td>
                  <td className="px-4 py-2">
                    <input
                      type="text" disabled={locked} value={r.order}
                      onChange={(e) => onUpdate(r.id, "order", e.target.value)}
                      placeholder="напр. 100234"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${isDupe || issues.missingOrder ? errBorder : okBorder}`}
                    />
                    {isDupe && <div className="text-xs text-rose-600 mt-1">Номер дублируется</div>}
                    {!isDupe && issues.missingOrder && <div className="text-xs text-rose-600 mt-1">Укажите номер заказа</div>}
                  </td>
                  <td className="px-4 py-2">
                    <StoreSelect
                      disabled={locked} value={r.store} stores={STORES_ZHASHYLCHA}
                      onChange={(v) => onUpdate(r.id, "store", v)}
                      hasError={Boolean(issues.missingStore || isDupeStore)}
                    />
                    {issues.missingStore && <div className="text-xs text-rose-600 mt-1">Выберите магазин</div>}
                    {!issues.missingStore && isDupeStore && <div className="text-xs text-rose-600 mt-1">На этот магазин уже есть заказ — проверьте дубли</div>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="decimal" disabled={locked} value={r.weight}
                      onChange={(e) => onUpdate(r.id, "weight", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingWeight ? errBorder : okBorder}`}
                    />
                    {issues.missingWeight && <div className="text-xs text-rose-600 mt-1">Укажите вес</div>}
                  </td>
                  <td className="px-4 py-2 text-center">
                    {!locked && (
                      <button onClick={() => onRemove(r.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!locked && (
          <button onClick={onAdd} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить заказ
          </button>
        )}
      </div>

      {!locked && (
        <div className="flex justify-end mt-4">
          <button onClick={onSubmit} className="flex items-center gap-2 bg-cyan-600 text-white text-sm font-semibold px-5 py-2.5 rounded-lg hover:opacity-90 transition-opacity shadow-sm">
            <Send size={15} /> Отправить в транспортный отдел
          </button>
        </div>
      )}
    </div>
  );
}

function ZhashylchaPanel({ date }) {
  // ввод только на сегодня: календарик наверху для ПРОСМОТРА —
  // назад архив прошлых дней, вперёд пустая форма
  const zhDate = date;
  const today = todayISO();
  const isToday = zhDate === today;
  const isFuture = zhDate > today;
  // приём заказов на сегодняшний список — до 11:00 (после — предупреждаем, но не блокируем)
  const lateNow = isToday && new Date().getHours() >= ZH_CUTOFF_HOUR;

  const [zhDay, setZhDay] = useState(emptyZhDay());
  const [zhLoading, setZhLoading] = useState(true);
  const [sub, setSub] = useState("milk");
  const [toast, setToast] = useState(null);
  const saveTimers = useRef({});
  const fileRef = useRef(null);
  // запасные пустые списки для документов, где форма ещё не создана (id стабильны)
  const fallbackMilk = useMemo(() => [makeEmptyYugRow()], []);
  const fallbackSof = useMemo(() => [makeEmptyRow()], []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    // будущая дата — заказы день в день, туда ещё рано, базу не трогаем вообще
    if (zhDate > todayISO()) {
      setZhDay(emptyZhDay());
      setZhLoading(false);
      return;
    }
    setZhLoading(true);
    const unsub = subscribeToZhashylchaDay(
      zhDate,
      (data) => {
        // самовосстановление списка машин — только для сегодняшнего дня;
        // для архивных дат ничего не досоздаём, это просто просмотр истории
        if (zhDate === todayISO() && (!data.vehicles || data.vehicles.length === 0)) {
          const seeded = seedZhashylchaVehicles();
          setZhDay({ ...data, vehicles: seeded });
          saveZhashylchaVehicles(zhDate, seeded).catch(() => {});
        } else {
          setZhDay(data);
        }
        setZhLoading(false);
      },
      () => setZhLoading(false)
    );
    return unsub;
  }, [zhDate]);

  const rowsMilk = zhDay.rows_milk || fallbackMilk;
  const rowsSof = zhDay.rows_sof || fallbackSof;
  const submittedMilk = Boolean(zhDay.submitted_milk);
  const submittedSof = Boolean(zhDay.submitted_sof);

  // номера заказов не должны повторяться ни внутри формы, ни между Молоком и СОФ
  const duplicateOrders = useMemo(() => {
    const counts = {};
    [...rowsMilk, ...rowsSof].forEach((r) => {
      const key = String(r.order || "").trim().toLowerCase();
      if (!key) return;
      counts[key] = (counts[key] || 0) + 1;
    });
    return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
  }, [rowsMilk, rowsSof]);

  const patchRows = useCallback(
    (kind, updater) => {
      const f = ZH_FORMS.find((x) => x.id === kind);
      const fallback = kind === "milk" ? fallbackMilk : fallbackSof;
      setZhDay((current) => {
        const nextRows = updater(current[f.rowsKey] || fallback);
        const next = { ...current, [f.rowsKey]: nextRows };
        const key = f.rowsKey;
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          saveZhashylchaRows(zhDate, nextRows, kind).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [zhDate, fallbackMilk, fallbackSof]
  );

  // ---- СОФ: ручной ввод ----
  const updateSof = (rowId, field, value) => {
    patchRows("sof", (rs) =>
      rs.map((r) => {
        if (r.id !== rowId) return r;
        let v = value;
        if (field === "euro" || field === "american") v = sanitizeHalfStep(value);
        if (field === "boxes") v = sanitizeQty(value);
        if (field === "weight") v = sanitizeWeight(value);
        return { ...r, [field]: v };
      })
    );
  };
  const addSof = () => patchRows("sof", (rs) => [...rs, makeEmptyRow()]);
  const removeSof = (rowId) => patchRows("sof", (rs) => (rs.length > 1 ? rs.filter((r) => r.id !== rowId) : rs));

  // ---- Молоко: файл 1С + ручные строки ----
  const updateMilk = (rowId, field, value) =>
    patchRows("milk", (rs) =>
      rs.map((r) => {
        if (r.id !== rowId) return r;
        const v = field === "weight" || field === "volume" ? sanitizeWeight(value) : value;
        return { ...r, [field]: v };
      })
    );
  const addMilk = () => patchRows("milk", (rs) => [...rs, makeEmptyYugRow()]);
  const removeMilk = (rowId) => patchRows("milk", (rs) => (rs.length > 1 ? rs.filter((r) => r.id !== rowId) : rs));

  const loadMilkFile = async (file) => {
    if (!file) return;
    let buf;
    try {
      buf = await file.arrayBuffer();
    } catch {
      return showToast("Не удалось прочитать файл");
    }
    const res = parseYugFile(buf, STORES_ZHASHYLCHA);
    if (res.error) return showToast(res.error);
    const merged = mergeYugLines(rowsMilk, res.lines);
    patchRows("milk", () => merged.rows);
    const noStore = res.lines.filter((l) => !l.store).length;
    showToast(
      `Загружено: новых ${merged.added}, обновлено ${merged.updated}` + (noStore ? `, магазин не найден: ${noStore} — выберите вручную` : "")
    );
  };

  const confirmLate = () =>
    !lateNow || window.confirm(`Приём заказов на сегодня — до ${ZH_CUTOFF_HOUR}:00, сейчас уже позже.\n\nВсё равно отправить в транспортный отдел?`);

  const submitMilk = async () => {
    const rows = rowsMilk.filter(yugHasData);
    if (rows.length === 0) return showToast("Нет заполненных строк для отправки");
    const bad = rows.filter((r) => yugIssues(r).incomplete).length;
    if (bad > 0) return showToast(bad === 1 ? "Одна строка заполнена не полностью — проверьте подсвеченные поля" : `${bad} строк заполнены не полностью — проверьте подсвеченные поля`);
    if (rows.some((r) => duplicateOrders.has(r.order.trim().toLowerCase()))) return showToast("Есть повторяющиеся номера заказов — исправьте перед отправкой");
    if (!confirmLate()) return;
    try {
      await setZhashylchaSubmitted(zhDate, true, "milk");
      showToast(`${ZH_DISPLAY_NAME} · Молоко: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const submitSof = async () => {
    const filled = rowsSof.filter((r) => sofIssues(r).hasData);
    if (filled.length === 0) return showToast("Нет заполненных строк для отправки");
    const incompleteCount = filled.filter((r) => sofIssues(r).incomplete).length;
    if (incompleteCount > 0) {
      return showToast(
        incompleteCount === 1
          ? "Одна строка заполнена не полностью — проверьте подсвеченные поля"
          : `${incompleteCount} строк заполнены не полностью — проверьте подсвеченные поля`
      );
    }
    if (filled.some((r) => duplicateOrders.has(r.order.trim().toLowerCase()))) return showToast("Есть повторяющиеся номера заказов — исправьте перед отправкой");
    const dupStores = findDuplicateStores(filled);
    if (filled.some((r) => dupStores.has(r.store.trim().toLowerCase()))) return showToast("На один магазин может быть только один заказ — исправьте повторяющиеся магазины");
    if (!confirmLate()) return;
    try {
      await setZhashylchaSubmitted(zhDate, true, "sof");
      showToast(`${ZH_DISPLAY_NAME} · СОФ: данные отправлены в транспортный отдел`);
    } catch {
      showToast("Не удалось отправить — проверьте связь и попробуйте снова");
    }
  };
  const unlockZh = (kind) => setZhashylchaSubmitted(zhDate, false, kind).catch(() => showToast("Не удалось изменить статус"));

  const patchVehicles = useCallback(
    (updater) => {
      setZhDay((current) => {
        const next = { ...current, vehicles: updater(current.vehicles || []) };
        const key = "vehicles";
        if (saveTimers.current[key]) clearTimeout(saveTimers.current[key]);
        saveTimers.current[key] = setTimeout(() => {
          saveZhashylchaVehicles(zhDate, next.vehicles).catch(() => showToast("Не удалось сохранить — проверьте связь"));
        }, 500);
        return next;
      });
    },
    [zhDate]
  );
  const addVehicle = () =>
    patchVehicles((vs) => [
      ...vs,
      { id: Math.random().toString(36).slice(2, 10), extId: "", plate: "", carrier: "УмайГрупп", pallets: "", tons: "", skills: "", from: "21:00", to: "19:00", start: ZH_SHIP_POINT, bodyType: "РЕФ", gb: false, maxPoints: "", custom: true, ready: false },
    ]);
  const updateVehicle = (id, field, value) => patchVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, [field]: value } : v)));
  const removeVehicle = (id) => patchVehicles((vs) => vs.filter((v) => v.id !== id));

  // выгрузка «Молоко» для ОТЛ: заказы одного магазина объединены, паллеты по весу/объёму
  const milkGroups = useMemo(() => collapseYugRows(rowsMilk), [rowsMilk]);
  const consolidated = useMemo(() => {
    if (!submittedMilk) return [];
    return milkGroups.map((g) => ({
      id: g.key, order: g.order, store: g.store || "—",
      total: g.pallets, weight: Math.round(g.weight * 100) / 100,
      shipPoint: ZH_SHIP_POINT, unloadSec: PALLET_UNLOAD_SEC, group: ZH_GROUP,
    }));
  }, [submittedMilk, milkGroups]);

  const exportZh = () => {
    if (consolidated.length === 0) return showToast("Нет данных для выгрузки — сначала отправьте заказы «Молоко»");
    const readyCount = (zhDay.vehicles || []).filter((v) => v.ready).length;
    if (!readyCount) return showToast("Сначала проставьте готовность хотя бы одного ТС");
    downloadZhashylchaWorkbook(zhDate, consolidated, zhDay.vehicles || []);
    showToast("Файл сформирован и скачан");
  };

  const dateLabel = fmtDateRu(zhDate);

  if (zhLoading) {
    return (
      <div className="flex items-center justify-center gap-2 text-sm text-stone-400 py-24">
        <Loader2 size={16} className="animate-spin" /> Загрузка данных за {dateLabel}…
      </div>
    );
  }

  if (isFuture) {
    return (
      <div className="space-y-4">
        <div className="bg-cyan-50 border border-cyan-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-cyan-800">
          <Moon size={14} />
          Отдельный контур: заказы подаются день в день, дата ввода всегда «сегодня» ({fmtDateRu(today)}).
        </div>
        <div className="bg-white border border-stone-200 rounded-xl px-6 py-16 text-center text-sm text-stone-400">
          {dateLabel} ещё не наступила — форма для {ZH_DISPLAY_NAME} откроется автоматически в этот день.
        </div>
      </div>
    );
  }

  const pill = (active) =>
    `flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${
      active ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
    }`;
  const milkTotals = {
    pallets: milkGroups.reduce((s, g) => s + g.pallets, 0),
    weight: milkGroups.reduce((s, g) => s + g.weight, 0),
    volume: milkGroups.reduce((s, g) => s + g.volume, 0),
  };

  return (
    <div className="space-y-5">
      <div className="bg-cyan-50 border border-cyan-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-cyan-800">
        <Moon size={14} />
        {isToday
          ? `Список на ${dateLabel}: заказы подаются до ${ZH_CUTOFF_HOUR}:00, доставка с 18:00 ${dateLabel} до 18:00 следующего дня. Дата доставки в выгрузке — ${dateLabel}. «Молоко» — выгрузка для ОТЛ, «СОФ» — только ввод, без выгрузки.`
          : `Архив за ${dateLabel} — только просмотр. Ввод и редактирование доступны исключительно на сегодняшний день (${fmtDateRu(today)}).`}
      </div>
      {lateNow && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-amber-800">
          <AlertTriangle size={14} />
          Приём заказов на сегодня — до {ZH_CUTOFF_HOUR}:00, уже позже. Заказы, поданные сейчас, лучше согласовать с транспортным отделом.
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        {[{ id: "milk", name: "Молоко", submitted: submittedMilk }, { id: "sof", name: "СОФ", submitted: submittedSof }].map((f) => {
          const active = sub === f.id;
          return (
            <button key={f.id} onClick={() => setSub(f.id)} className={pill(active)}>
              <span className={`h-1.5 w-1.5 rounded-full ${f.submitted ? ACCENT.cyan.dot : "bg-stone-300"}`} />
              {f.name}
              {f.submitted && <Lock size={12} className={active ? "text-stone-300" : "text-stone-400"} />}
            </button>
          );
        })}
        <button onClick={() => setSub("otl")} className={pill(sub === "otl")}>
          <Truck size={14} /> Для ОТЛ (Жашылча)
        </button>
      </div>

      {sub === "milk" ? (
        <YugZhashylchaPanel
          rows={rowsMilk}
          submitted={submittedMilk}
          readOnly={!isToday}
          stores={STORES_ZHASHYLCHA}
          heading={`${ZH_DISPLAY_NAME} · Молоко`}
          description={`Заказы на ${dateLabel}: загрузите файл из 1С или добавьте строки вручную. Магазин подбирается по названию, а если не нашёлся — выберите из списка. Заказы одного магазина объединяются в один (вес и объём суммируются). Паллеты: до 500 кг и до 1 м³ — одна паллета, больше по весу или объёму — несколько. Точка отгрузки — ${ZH_SHIP_POINT}, группа — ${ZH_GROUP}.`}
          dateLabel={dateLabel}
          onUpdate={updateMilk}
          onAdd={addMilk}
          onRemove={removeMilk}
          onSubmit={submitMilk}
          onUnlock={() => unlockZh("milk")}
          onFile={loadMilkFile}
        />
      ) : sub === "sof" ? (
        <ZhOrdersBlock
          title="СОФ"
          rows={rowsSof}
          submitted={submittedSof}
          canEdit={isToday}
          duplicateOrders={duplicateOrders}
          onUpdate={updateSof}
          onAdd={addSof}
          onRemove={removeSof}
          onSubmit={submitSof}
          onUnlock={() => unlockZh("sof")}
          dateLabel={dateLabel}
        />
      ) : (
        <div className="space-y-8">
          <div>
            <div className="flex items-center justify-between mb-3 gap-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500">
                  Для ОТЛ · {ZH_DISPLAY_NAME} · Молоко — {dateLabel} · {consolidated.length} заказ(ов)
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Заказы одного магазина объединены: номер — первого заказа, вес — сумма, паллеты по весу (500 кг на паллету) · разгрузка: {PALLET_UNLOAD_SEC} с/паллету, {POINT_UNLOAD_SEC} с/точку · точка отгрузки: {ZH_SHIP_POINT} · группа: {ZH_GROUP} · «СОФ» в выгрузку не входит
                </p>
              </div>
              <button onClick={exportZh} className="flex items-center gap-2 bg-stone-900 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-stone-700 transition-colors whitespace-nowrap">
                <Download size={15} /> Скачать в Excel
              </button>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                    <th className="text-left font-semibold px-4 py-3">Магазин</th>
                    <th className="text-left font-semibold px-4 py-3">Заказ №</th>
                    <th className="text-left font-semibold px-4 py-3">Объединено</th>
                    <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
                    <th className="text-right font-semibold px-4 py-3">Объём, м³</th>
                    <th className="text-right font-semibold px-4 py-3">Паллеты</th>
                  </tr>
                </thead>
                <tbody>
                  {!submittedMilk || milkGroups.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-stone-400">
                        Пока нет отправленных данных. Ждём кнопку «Отправить в транспортный отдел» во вкладке «Молоко».
                      </td>
                    </tr>
                  ) : (
                    milkGroups.map((g) => (
                      <tr key={g.key} className="border-t border-stone-100">
                        <td className="px-4 py-2 text-stone-700">{g.store || "—"}</td>
                        <td className="px-4 py-2 font-mono">{g.order}</td>
                        <td className="px-4 py-2 text-xs text-stone-500">{g.count > 1 ? `${g.count} заказа: ${g.orders.join(", ")}` : "—"}</td>
                        <td className="px-4 py-2 text-right font-mono text-stone-600">{g.weight}</td>
                        <td className="px-4 py-2 text-right font-mono text-stone-600">{g.volume}</td>
                        <td className="px-4 py-2 text-right font-mono font-semibold text-stone-900">{g.pallets}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {submittedMilk && milkGroups.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-stone-200 bg-stone-50">
                      <td colSpan={3} className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-stone-500">Итого</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(milkTotals.weight * 100) / 100}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(milkTotals.volume * 100) / 100}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{milkTotals.pallets}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div>
      <h3 className="text-sm font-bold uppercase tracking-wide text-stone-500 mb-3">Транспорт ({ZH_DISPLAY_NAME})</h3>
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm min-w-[880px]">
          <thead>
            <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
              <th className="text-left font-semibold px-4 py-3 w-32">Госномер</th>
              <th className="text-left font-semibold px-4 py-3 w-44">Точка старта</th>
              <th className="text-right font-semibold px-4 py-3 w-24">Вместим., палл.</th>
              <th className="text-right font-semibold px-4 py-3 w-24">Грузопод-ть, т</th>
              <th className="text-left font-semibold px-4 py-3 w-24">ГБ</th>
              <th className="text-right font-semibold px-4 py-3 w-24">Точек доставки</th>
              <th className="text-left font-semibold px-4 py-3 w-24">Погрузка с</th>
              <th className="text-left font-semibold px-4 py-3 w-32">Готов на завтра</th>
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {(zhDay.vehicles || []).map((v) => (
              <tr key={v.id} className="border-t border-stone-100">
                <td className="px-4 py-2">
                  <input type="text" disabled={!isToday || !v.custom} value={v.plate} onChange={(e) => updateVehicle(v.id, "plate", e.target.value)} placeholder="Госномер" className="w-full font-mono text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400" />
                </td>
                <td className="px-4 py-2">
                  <select
                    disabled={!isToday}
                    value={v.start || ""}
                    onChange={(e) => updateVehicle(v.id, "start", e.target.value)}
                    className="w-full text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 bg-white disabled:bg-stone-50 disabled:text-stone-400"
                  >
                    <option value="">— выбрать точку —</option>
                    {ZH_START_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-2">
                  <input type="text" inputMode="numeric" disabled={!isToday} value={v.pallets} onChange={(e) => updateVehicle(v.id, "pallets", sanitizeQty(e.target.value))} placeholder="0" className="w-full font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400" />
                </td>
                <td className="px-4 py-2">
                  <input type="text" inputMode="numeric" disabled={!isToday} value={v.tons} onChange={(e) => updateVehicle(v.id, "tons", sanitizeQty(e.target.value))} placeholder="0" className="w-full font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400" />
                </td>
                <td className="px-4 py-2">
                  <button
                    disabled={!isToday}
                    onClick={() => updateVehicle(v.id, "gb", !v.gb)}
                    className={`flex items-center gap-2 text-sm font-semibold px-3 py-1.5 rounded-full transition-colors disabled:opacity-50 ${v.gb ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-400"}`}
                  >
                    {v.gb ? <CheckCircle2 size={14} /> : <Circle size={14} />} {v.gb ? "Есть" : "Нет"}
                  </button>
                </td>
                <td className="px-4 py-2">
                  <input type="text" inputMode="numeric" disabled={!isToday} value={v.maxPoints} onChange={(e) => updateVehicle(v.id, "maxPoints", sanitizeQty(e.target.value))} placeholder="0" className="w-full font-mono text-sm text-right rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400" />
                </td>
                <td className="px-4 py-2">
                  <select
                    disabled={!isToday}
                    value={v.from || "21:00"}
                    onChange={(e) => updateVehicle(v.id, "from", e.target.value)}
                    className="w-full text-sm rounded-md border border-stone-300 px-2 py-1.5 outline-none focus:ring-2 focus:ring-stone-400 bg-white disabled:bg-stone-50 disabled:text-stone-400"
                  >
                    {ZH_LOAD_TIME_OPTIONS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-2">
                  <button
                    disabled={!isToday}
                    onClick={() => updateVehicle(v.id, "ready", !v.ready)}
                    className={`flex items-center gap-2 text-sm font-semibold px-3 py-1.5 rounded-full transition-colors disabled:opacity-50 ${v.ready ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-400"}`}
                  >
                    {v.ready ? <CheckCircle2 size={14} /> : <Circle size={14} />} {v.ready ? "Готов" : "Не готов"}
                  </button>
                </td>
                <td className="px-4 py-2 text-center">
                  {isToday && (
                    <button onClick={() => removeVehicle(v.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                      <Trash2 size={16} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isToday && (
          <button onClick={addVehicle} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить ТС
          </button>
        )}
      </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-stone-900 text-white text-sm font-medium px-4 py-3 rounded-lg shadow-lg flex items-center gap-2">
          <AlertTriangle size={14} className="text-amber-400" /> {toast}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Холод Юг: своя дата отгрузки (пн, ср, пт, сб) и подвкладки —
// Садыгалиева (заморозка), Жашылча (загрузка из файла 1С), Транзит Юг, Хлебзавод, ККЦП, Для ОТЛ
// ---------------------------------------------------------------------------

function YugDateBar({ date, onChange }) {
  return (
    <div className="bg-white border border-sky-200 rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap">
      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-700">
        <Snowflake size={13} /> Дата отгрузки
      </span>
      <button onClick={() => onChange(stepShipDate(date, -1))} className="p-1.5 rounded-md border border-stone-300 text-stone-600 hover:border-stone-500" title="Предыдущая отгрузка">
        <ChevronLeft size={15} />
      </button>
      <label className="flex items-center gap-2 bg-stone-50 border border-stone-300 rounded-lg px-3 py-1.5">
        <input type="date" value={date} onChange={(e) => onChange(e.target.value)} className="bg-transparent text-sm font-mono font-semibold text-stone-900 outline-none" />
        <span className="text-xs font-bold text-sky-700">{weekdayShort(date)}</span>
      </label>
      <button onClick={() => onChange(stepShipDate(date, 1))} className="p-1.5 rounded-md border border-stone-300 text-stone-600 hover:border-stone-500" title="Следующая отгрузка">
        <ChevronRight size={15} />
      </button>
      <button onClick={() => onChange(nextShipDate(todayISO()))} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900">
        Ближайшая
      </button>
      <span className="text-xs text-stone-400">
        Отгрузка по пн, ср, пт и сб. Заявки вводят накануне и копят до дня отгрузки; новый пустой список открывается со следующей датой отгрузки.
      </span>
    </div>
  );
}

// Дата отгрузки для РЦ Базар-Коргон и РЦ Ош: по понедельникам, средам и пятницам
const SHIP_BAR_TONES = {
  orange: { border: "border-orange-200", text: "text-orange-700" },
  emerald: { border: "border-emerald-200", text: "text-emerald-700" },
};
function ShipDateBar({ date, onChange, tone = "orange", title = "" }) {
  const t = SHIP_BAR_TONES[tone] || SHIP_BAR_TONES.orange;
  const step = (dir) => stepShipDate(date, dir, BK_OSH_SHIP_WEEKDAYS);
  return (
    <div className={`bg-white border ${t.border} rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap mb-5`}>
      <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${t.text}`}>
        <MapPin size={13} /> {title} · дата отгрузки
      </span>
      <button onClick={() => onChange(step(-1))} className="p-1.5 rounded-md border border-stone-300 text-stone-600 hover:border-stone-500" title="Предыдущая отгрузка">
        <ChevronLeft size={15} />
      </button>
      <label className="flex items-center gap-2 bg-stone-50 border border-stone-300 rounded-lg px-3 py-1.5">
        <input type="date" value={date} onChange={(e) => onChange(e.target.value)} className="bg-transparent text-sm font-mono font-semibold text-stone-900 outline-none" />
        <span className={`text-xs font-bold ${t.text}`}>{weekdayShort(date)}</span>
      </label>
      <button onClick={() => onChange(step(1))} className="p-1.5 rounded-md border border-stone-300 text-stone-600 hover:border-stone-500" title="Следующая отгрузка">
        <ChevronRight size={15} />
      </button>
      <button onClick={() => onChange(nextShipDate(todayISO(), BK_OSH_SHIP_WEEKDAYS))} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900">
        Ближайшая
      </button>
      <span className="text-xs text-stone-400">
        Отгрузка ежедневно. Выберите дату отгрузки: стрелки переключают на предыдущий и следующий день.
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Регионы (бывший «Север»): Садыгалиева (заморозка), ККЦП, Хлебзавод — обычные формы, своя коллекция,
// любая дата (по календарю сверху); РЦ Жашылча (Молоко/СОФ) — отдельный блок со своей
// логикой. Список магазинов пока — каракольские.
// ---------------------------------------------------------------------------

function SeverPanel({ date, sDay, loading, sub, onSubChange, whp, consolidated, onExport, zh }) {
  const dateLabel = fmtDateRu(date);
  const whId = SEVER_WAREHOUSE_IDS.includes(sub) ? sub : SEVER_WAREHOUSE_IDS[0];
  const pill = (active) =>
    `flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${
      active ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
    }`;

  return (
    <div className="space-y-5">
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-indigo-800">
        <Compass size={14} />
        Регионы: заказы на {dateLabel}. Отдельные данные, отдельная выгрузка (только лист Orders, точка отгрузки — склад заказа). Жашылча (Молоко и СОФ) — заказы из файла 1С или вручную, точка отгрузки — РЦ Жашылча.
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {SEVER_WHS.map((w) => {
          const submitted = sDay[`submitted_${w.id}`];
          const active = sub === w.id;
          return (
            <button key={w.id} onClick={() => onSubChange(w.id)} className={pill(active)}>
              <span className={`h-1.5 w-1.5 rounded-full ${submitted ? ACCENT[w.accent].dot : "bg-stone-300"}`} />
              {w.name}
              {submitted && <Lock size={12} className={active ? "text-stone-300" : "text-stone-400"} />}
            </button>
          );
        })}
        {SEVER_ZH_FORMS.map((f) => {
          const submitted = sDay[`submitted_${f.id}`];
          const active = sub === f.id;
          return (
            <button key={f.id} onClick={() => onSubChange(f.id)} className={pill(active)}>
              <span className={`h-1.5 w-1.5 rounded-full ${submitted ? ACCENT.cyan.dot : "bg-stone-300"}`} />
              {f.name}
              {submitted && <Lock size={12} className={active ? "text-stone-300" : "text-stone-400"} />}
            </button>
          );
        })}
        <button onClick={() => onSubChange("otl")} className={pill(sub === "otl")}>
          <Truck size={14} /> Для ОТЛ (Регионы)
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-stone-400 py-24">
          <Loader2 size={16} className="animate-spin" /> Загрузка данных («Регионы») за {dateLabel}…
        </div>
      ) : sub === "otl" ? (
        <OtlPanel
          day={sDay}
          consolidated={consolidated}
          onExport={onExport}
          dateLabel={dateLabel}
          warehouses={SEVER_STATUS_WHS}
          showTransport={false}
          titlePrefix="Регионы"
        />
      ) : SEVER_ZH_KEYS.includes(sub) ? (
        <YugZhashylchaPanel
          key={`sever_${sub}`}
          rows={sDay[`rows_${sub}`] || []}
          submitted={sDay[`submitted_${sub}`]}
          dateLabel={dateLabel}
          stores={SEVER_STORES}
          weightOnly={sub === "zh_sof"}
          heading={`Регионы · ${SEVER_ZH_FORMS.find((f) => f.id === sub).name}`}
          onUpdate={(rowId, field, value) => zh.onUpdate(sub, rowId, field, value)}
          onAdd={() => zh.onAdd(sub)}
          onRemove={(rowId) => zh.onRemove(sub, rowId)}
          onSubmit={() => zh.onSubmit(sub)}
          onUnlock={() => zh.onUnlock(sub)}
          onFile={(file) => zh.onFile(sub, file)}
        />
      ) : (
        <WarehousePanel
          key={`sever_${whId}`}
          wh={SEVER_WHS.find((w) => w.id === whId)}
          prefix="Регионы"
          rows={sDay[`rows_${whId}`] || []}
          submitted={sDay[`submitted_${whId}`]}
          date={date}
          onCopyPrev={() => whp.copyPrev(whId)}
          duplicateOrders={whp.duplicates}
          onUpdate={(rowId, field, value) => whp.update(whId, rowId, field, value)}
          onPasteQty={(rowId, field, raw) => whp.update(whId, rowId, field, sanitizeQty(raw))}
          onAdd={() => whp.add(whId)}
          onRemove={(rowId) => whp.remove(whId, rowId)}
          onSubmit={() => whp.submit(whId)}
          onUnlock={() => whp.unlock(whId)}
          dateLabel={dateLabel}
          stores={SEVER_STORES}
        />
      )}
    </div>
  );
}

function HolodYugPanel({ date, onDateChange, yDay, loading, sub, onSubChange, whp, zh, tr, consolidated, onExport }) {
  const dateLabel = fmtDateRu(date);
  const whId = YUG_WH_IDS.includes(sub) ? sub : "sagadalieva_zamorozka";
  const pill = (active) =>
    `flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-full border transition-colors ${
      active ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300 hover:border-stone-500"
    }`;
  const subs = [
    { id: "sagadalieva_zamorozka", name: "Садыгалиева (заморозка)", accent: "rose" },
    { id: "zhashylcha", name: YUG_ZH_NAME, accent: "cyan" },
    { id: "transit_yug", name: YUG_TR_NAME, accent: "teal" },
    { id: "hlebzavod", name: "Хлебзавод", accent: "amber" },
    { id: "kkcp", name: "ККЦП", accent: "violet" },
    { id: "kcp", name: "КЦП (Кулинария)", accent: "cyan" },
  ];

  return (
    <div className="space-y-5">
      <YugDateBar date={date} onChange={onDateChange} />

      <div className="flex items-center gap-2 flex-wrap">
        {subs.map((w) => {
          const submitted = yDay[`submitted_${w.id}`];
          const active = sub === w.id;
          return (
            <button key={w.id} onClick={() => onSubChange(w.id)} className={pill(active)}>
              <span className={`h-1.5 w-1.5 rounded-full ${submitted ? ACCENT[w.accent].dot : "bg-stone-300"}`} />
              {w.name}
              {submitted && <Lock size={12} className={active ? "text-stone-300" : "text-stone-400"} />}
            </button>
          );
        })}
        <button onClick={() => onSubChange("otl")} className={pill(sub === "otl")}>
          <Truck size={14} /> Для ОТЛ (Холод Юг)
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-stone-400 py-24">
          <Loader2 size={16} className="animate-spin" /> Загрузка данных Холод Юг за {dateLabel}…
        </div>
      ) : sub === "otl" ? (
        <OtlPanel
          day={yDay}
          consolidated={consolidated}
          onExport={onExport}
          dateLabel={dateLabel}
          warehouses={YUG_STATUS_WHS}
          showTransport={false}
          titlePrefix="Холод Юг"
        />
      ) : sub === "zhashylcha" ? (
        <YugZhashylchaPanel
          rows={yDay.rows_zhashylcha || []}
          submitted={yDay.submitted_zhashylcha}
          dateLabel={dateLabel}
          {...zh}
        />
      ) : sub === "transit_yug" ? (
        <YugTransitPanel
          rows={yDay.rows_transit_yug || []}
          submitted={yDay.submitted_transit_yug}
          date={date}
          dateLabel={dateLabel}
          {...tr}
        />
      ) : (
        <WarehousePanel
          key={`yug_${whId}`}
          wh={YUG_WHS.find((w) => w.id === whId)}
          prefix="Холод Юг"
          rows={yDay[`rows_${whId}`] || []}
          submitted={yDay[`submitted_${whId}`]}
          date={date}
          onCopyPrev={() => whp.onCopyPrev(whId)}
          duplicateOrders={whp.duplicateOrders}
          onUpdate={(rowId, field, value) => whp.onUpdate(whId, rowId, field, value)}
          onPasteQty={(rowId, field, raw) => whp.onUpdate(whId, rowId, field, sanitizeQty(raw))}
          onAdd={() => whp.onAdd(whId)}
          onRemove={(rowId) => whp.onRemove(whId, rowId)}
          onSubmit={() => whp.onSubmit(whId)}
          onUnlock={() => whp.onUnlock(whId)}
          dateLabel={dateLabel}
          stores={HOLOD_YUG_STORES}
        />
      )}
    </div>
  );
}

function YugZhashylchaPanel({ rows, submitted: submittedProp, dateLabel, onUpdate, onAdd, onRemove, onSubmit, onUnlock, onFile, stores = HOLOD_YUG_STORES, heading, description, readOnly = false, weightOnly = false }) {
  // архивный просмотр: всё заблокировано, но без плашки «отправлено»
  const submitted = Boolean(submittedProp) || readOnly;
  const fileRef = useRef(null);
  const a = ACCENT.cyan;

  const dupOrders = useMemo(() => {
    const counts = {};
    rows.forEach((r) => {
      const k = String(r.order || "").trim().toLowerCase();
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
  }, [rows]);

  const collapsed = useMemo(() => collapseYugRows(rows, weightOnly), [rows, weightOnly]);
  const totalPallets = collapsed.reduce((s, g) => s + g.pallets, 0);
  const totalWeight = collapsed.reduce((s, g) => s + g.weight, 0);
  const noStoreCount = rows.filter((r) => yugHasData(r) && !r.store).length;
  const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-400";
  const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";

  return (
    <div className="space-y-5">
      <div>
        <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${a.text} mb-1`}>
          <span className={`h-2 w-2 rounded-full ${a.dot}`} /> {heading || `Холод Юг · ${YUG_ZH_NAME}`}
        </div>
        <p className="text-sm text-stone-500">
          {description || `Заказы на отгрузку ${dateLabel}: загрузите файл из 1С или добавьте строки вручную. Магазин подбирается по названию, а если не нашёлся — выберите из списка. Заказы одного магазина объединяются в один (вес и объём суммируются). Паллеты: до 500 кг и до 1 м³ — одна паллета, больше по весу или объёму — несколько. Точка отгрузки — ${YUG_ZH_SHIP_POINT}, группа — ${YUG_ZH_GROUP}.`}
        </p>
      </div>

      {submittedProp && (
        <div className="flex items-center justify-between gap-3 bg-stone-100 border border-stone-300 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-stone-700">
            <Lock size={15} className="text-stone-500" /> Данные на {dateLabel} отправлены в транспортный отдел. Редактирование заблокировано.
          </div>
          {!readOnly && (
            <button onClick={onUnlock} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900 whitespace-nowrap">
              Вернуть на редактирование
            </button>
          )}
        </div>
      )}

      {!submitted && (
        <div className="flex items-center gap-3 flex-wrap">
          <input
            ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden"
            onChange={(e) => {
              const f = e.target.files && e.target.files[0];
              e.target.value = "";
              onFile(f);
            }}
          />
          <button onClick={() => fileRef.current && fileRef.current.click()} className="flex items-center gap-2 bg-cyan-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:opacity-90">
            <Upload size={15} /> Загрузить файл из 1С
          </button>
          <span className="text-xs text-stone-400">
            Повторная загрузка: заказы с тем же номером обновляются, новые добавляются, остальные строки не меняются.
          </span>
        </div>
      )}

      <div className="flex items-center gap-6 flex-wrap text-sm">
        <span className="text-stone-500">Строк в файле/списке: <b className="font-mono text-stone-900">{rows.filter(yugHasData).length}</b></span>
        <span className="text-stone-500">Магазинов: <b className="font-mono text-stone-900">{collapsed.length}</b></span>
        <span className="text-stone-500">Паллет: <b className="font-mono text-stone-900">{totalPallets}</b></span>
        <span className="text-stone-500">Вес: <b className="font-mono text-stone-900">{Math.round(totalWeight * 100) / 100} кг</b></span>
        {noStoreCount > 0 && (
          <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
            <AlertTriangle size={14} /> Без магазина: {noStoreCount}
          </span>
        )}
      </div>

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
              <th className="text-left font-semibold px-4 py-3 w-10">#</th>
              <th className="text-left font-semibold px-4 py-3 w-44">Заказ №</th>
              <th className="text-left font-semibold px-4 py-3">Магазин</th>
              <th className="text-left font-semibold px-4 py-3 w-32">Вес, кг</th>
              {!weightOnly && <th className="text-left font-semibold px-4 py-3 w-32">Объём, м³</th>}
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const issues = yugIssues(r, false, weightOnly);
              const isDupe = String(r.order || "").trim() && dupOrders.has(r.order.trim().toLowerCase());
              return (
                <tr key={r.id} className="border-t border-stone-100 align-top">
                  <td className="px-4 py-2 text-stone-400 font-mono text-xs pt-2.5">{i + 1}</td>
                  <td className="px-4 py-2">
                    <input
                      type="text" disabled={submitted} value={r.order}
                      onChange={(e) => onUpdate(r.id, "order", e.target.value)}
                      placeholder="Номер ERP"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${isDupe || issues.missingOrder ? errBorder : okBorder}`}
                    />
                    {isDupe && <div className="text-xs text-rose-600 mt-1">Номер дублируется</div>}
                    {!isDupe && issues.missingOrder && <div className="text-xs text-rose-600 mt-1">Укажите номер заказа</div>}
                  </td>
                  <td className="px-4 py-2">
                    <StoreSelect disabled={submitted} value={r.store} stores={stores} onChange={(v) => onUpdate(r.id, "store", v)} hasError={Boolean(issues.missingStore)} />
                    {issues.missingStore && (
                      <div className="text-xs text-rose-600 mt-1">
                        {r.rawStore ? `Магазин не найден по названию «${r.rawStore}» — выберите вручную` : "Выберите магазин"}
                      </div>
                    )}
                    {!issues.missingStore && r.rawStore && r.rawStore !== r.store && (
                      <div className="text-xs text-stone-400 mt-1">В файле: {r.rawStore}</div>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="decimal" disabled={submitted} value={r.weight}
                      onChange={(e) => onUpdate(r.id, "weight", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                    />
                  </td>
                  {!weightOnly && <td className="px-4 py-2">
                    <input
                      type="text" inputMode="decimal" disabled={submitted} value={r.volume}
                      onChange={(e) => onUpdate(r.id, "volume", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                    />
                    {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите вес или объём</div>}
                  </td>}
                  <td className="px-4 py-2 text-center">
                    {!submitted && (
                      <button onClick={() => onRemove(r.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!submitted && (
          <button onClick={onAdd} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить заказ
          </button>
        )}
      </div>

      {collapsed.length > 0 && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500 mb-1">Что уйдёт в ОТЛ · {collapsed.length} заказ(ов)</h2>
          <p className="text-xs text-stone-400 mb-3">
            {weightOnly ? "Заказы одного магазина объединены: номер — первого заказа, вес — сумма, паллеты считаются по весу." : "Заказы одного магазина объединены: номер — первого заказа, вес и объём — суммы, паллеты считаются по суммам."}
          </p>
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                  <th className="text-left font-semibold px-4 py-3">Магазин</th>
                  <th className="text-left font-semibold px-4 py-3">Заказ №</th>
                  <th className="text-left font-semibold px-4 py-3">Объединено</th>
                  <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
                  {!weightOnly && <th className="text-right font-semibold px-4 py-3">Объём, м³</th>}
                  <th className="text-right font-semibold px-4 py-3">Паллеты</th>
                </tr>
              </thead>
              <tbody>
                {collapsed.map((g) => (
                  <tr key={g.key} className="border-t border-stone-100">
                    <td className="px-4 py-2 text-stone-700">{g.store || <span className="text-rose-600">— не выбран —</span>}</td>
                    <td className="px-4 py-2 font-mono">{g.order}</td>
                    <td className="px-4 py-2 text-xs text-stone-500">{g.count > 1 ? `${g.count} заказа: ${g.orders.join(", ")}` : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono text-stone-600">{g.weight}</td>
                    {!weightOnly && <td className="px-4 py-2 text-right font-mono text-stone-600">{g.volume}</td>}
                    <td className="px-4 py-2 text-right font-mono font-semibold text-stone-900">{g.pallets}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-stone-200 bg-stone-50">
                  <td colSpan={3} className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-stone-500">Итого</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(totalWeight * 100) / 100}</td>
                  {!weightOnly && <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(collapsed.reduce((s, g) => s + g.volume, 0) * 100) / 100}</td>}
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{totalPallets}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {!submitted && (
        <div className="flex justify-end">
          <button onClick={onSubmit} className={`flex items-center gap-2 ${a.bg} text-white text-sm font-semibold px-5 py-2.5 rounded-lg hover:opacity-90 transition-opacity shadow-sm`}>
            <Send size={15} /> Отправить в транспортный отдел
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Холод Юг · Транзит Юг: вручную — номер заказа, магазин, вес, объём, товарная группа
// (заморозка или охлажденка). Паллеты — как у Жашылчи: до 500 кг и до 1 м³ — одна паллета,
// больше по весу или объёму — несколько. Заказы одного магазина и одной группы объединяются.
// ---------------------------------------------------------------------------

function YugTransitPanel({ rows, submitted: submittedProp, date, dateLabel, onCopyPrev, onUpdate, onAdd, onRemove, onSubmit, onUnlock }) {
  const a = ACCENT.teal;
  const { blocked, reopened, request: requestUnlock } = useSheetBlocked("Холод Юг", date, "transit_yug", submittedProp);
  const submitted = submittedProp || blocked;

  const dupOrders = useMemo(() => {
    const counts = {};
    rows.forEach((r) => {
      const k = String(r.order || "").trim().toLowerCase();
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    return new Set(Object.keys(counts).filter((k) => counts[k] > 1));
  }, [rows]);

  const collapsed = useMemo(() => collapseYugRows(rows), [rows]);
  const totalPallets = collapsed.reduce((s, g) => s + g.pallets, 0);
  const totalWeight = collapsed.reduce((s, g) => s + g.weight, 0);
  const errBorder = "border-rose-400 bg-rose-50 focus:ring-2 focus:ring-rose-400";
  const okBorder = "border-stone-300 focus:ring-2 focus:ring-stone-400";

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
      <div>
        <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${a.text} mb-1`}>
          <span className={`h-2 w-2 rounded-full ${a.dot}`} /> Холод Юг · {YUG_TR_NAME}
        </div>
        <p className="text-sm text-stone-500">
          Заказ №, магазин, вес, объём (или коробки) и товарная группа на отгрузку {dateLabel}. Паллеты: до {500} кг и до {1} м³ — одна паллета,
          больше по весу или объёму — несколько. Коробки пересчитываются в паллеты автоматически (до 20 шт — 0,5 паллеты, 21–40 — 1 и так далее); если указаны и вес/объём, и коробки, берётся большее число паллет. Заказы одного магазина в одной группе объединяются в один (вес, объём и коробки суммируются). Точка отгрузки — {YUG_TR_SHIP_POINT}.
        </p>
      </div>
      {onCopyPrev && !submitted && (
        <button onClick={onCopyPrev} className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-stone-700 bg-white border border-stone-300 hover:border-stone-500 rounded-lg px-3 py-2">
          <CopyPlus size={14} /> Перенести заказы с прошлого дня
        </button>
      )}
      </div>

      {blocked && (
        <div className="flex items-center gap-2 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg px-4 py-3 text-sm font-semibold">
          <Lock size={15} /> Заблокировано (данные не поданы вовремя). Подача на {dateLabel} закрывалась накануне в {SUBMIT_DEADLINE_LABEL}.
          <button onClick={requestUnlock} className="ml-auto text-xs font-semibold underline underline-offset-2 whitespace-nowrap">Разрешить подачу (ОТЛ)</button>
        </div>
      )}
      {reopened && (
        <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg px-4 py-3 text-sm">
          <Lock size={15} /> Подача на {dateLabel} открыта ОТЛ по запросу — отправьте данные в транспортный отдел.
        </div>
      )}
      {submittedProp && (
        <div className="flex items-center justify-between gap-3 bg-stone-100 border border-stone-300 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-stone-700">
            <Lock size={15} className="text-stone-500" /> Данные на {dateLabel} отправлены в транспортный отдел. Редактирование заблокировано.
          </div>
          <button onClick={onUnlock} className="text-xs font-semibold text-stone-600 underline underline-offset-2 hover:text-stone-900 whitespace-nowrap">
            Вернуть на редактирование
          </button>
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
              <th className="text-left font-semibold px-4 py-3 w-10">#</th>
              <th className="text-left font-semibold px-4 py-3 w-44">Заказ №</th>
              <th className="text-left font-semibold px-4 py-3">Магазин</th>
              <th className="text-left font-semibold px-4 py-3 w-32">Вес, кг</th>
              <th className="text-left font-semibold px-4 py-3 w-32">Объём, м³</th>
              <th className="text-left font-semibold px-4 py-3 w-28">Коробки</th>
              <th className="text-left font-semibold px-4 py-3 w-44">Товарная группа</th>
              <th className="text-right font-semibold px-4 py-3 w-24">Паллеты</th>
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const issues = yugIssues(r, true, false, true);
              const isDupe = String(r.order || "").trim() && dupOrders.has(r.order.trim().toLowerCase());
              const rowBoxes = parseInt(r.boxes, 10) || 0;
              const rowWv = parseFloat(r.weight) > 0 || parseFloat(r.volume) > 0 ? yugPallets(r.weight, r.volume) : 0;
              const rowPallets = rowWv > 0 || rowBoxes > 0 ? Math.max(rowWv, yugBoxesToPallets(rowBoxes)) : null;
              return (
                <tr key={r.id} className="border-t border-stone-100 align-top">
                  <td className="px-4 py-2 text-stone-400 font-mono text-xs pt-2.5">{i + 1}</td>
                  <td className="px-4 py-2">
                    <input
                      type="text" disabled={submitted} value={r.order}
                      onChange={(e) => onUpdate(r.id, "order", e.target.value)}
                      placeholder="напр. 100234"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${isDupe || issues.missingOrder ? errBorder : okBorder}`}
                    />
                    {isDupe && <div className="text-xs text-rose-600 mt-1">Номер дублируется</div>}
                    {!isDupe && issues.missingOrder && <div className="text-xs text-rose-600 mt-1">Укажите номер заказа</div>}
                  </td>
                  <td className="px-4 py-2">
                    <StoreSelect disabled={submitted} value={r.store} stores={HOLOD_YUG_STORES} onChange={(v) => onUpdate(r.id, "store", v)} hasError={Boolean(issues.missingStore)} />
                    {issues.missingStore && <div className="text-xs text-rose-600 mt-1">Выберите магазин</div>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="decimal" disabled={submitted} value={r.weight}
                      onChange={(e) => onUpdate(r.id, "weight", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="decimal" disabled={submitted} value={r.volume}
                      onChange={(e) => onUpdate(r.id, "volume", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                    />
                    {issues.missingQty && <div className="text-xs text-rose-600 mt-1">Укажите вес, объём или коробки</div>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="text" inputMode="numeric" disabled={submitted} value={r.boxes || ""}
                      onChange={(e) => onUpdate(r.id, "boxes", e.target.value)}
                      placeholder="0"
                      className={`w-full font-mono text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 ${issues.missingQty ? errBorder : okBorder}`}
                    />
                  </td>
                  <td className="px-4 py-2">
                    <select
                      disabled={submitted} value={r.category || ""}
                      onChange={(e) => onUpdate(r.id, "category", e.target.value)}
                      className={`w-full text-sm rounded-md border px-2 py-1.5 outline-none disabled:bg-stone-50 disabled:text-stone-400 bg-white ${issues.missingCategory ? errBorder : okBorder}`}
                    >
                      <option value="">— выбрать группу —</option>
                      {YUG_TR_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    {issues.missingCategory && <div className="text-xs text-rose-600 mt-1">Укажите группу</div>}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-stone-600 pt-2.5">{rowPallets ?? "—"}</td>
                  <td className="px-4 py-2 text-center">
                    {!submitted && (
                      <button onClick={() => onRemove(r.id)} className="text-stone-300 hover:text-rose-500 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!submitted && (
          <button onClick={onAdd} className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-50 py-3 border-t border-stone-100 transition-colors">
            <Plus size={15} /> Добавить заказ
          </button>
        )}
      </div>

      {collapsed.length > 0 && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500 mb-1">Что уйдёт в ОТЛ · {collapsed.length} заказ(ов)</h2>
          <p className="text-xs text-stone-400 mb-3">
            Заказы одного магазина в одной группе объединены: номер — первого заказа, вес и объём — суммы, паллеты считаются по суммам.
          </p>
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                  <th className="text-left font-semibold px-4 py-3">Магазин</th>
                  <th className="text-left font-semibold px-4 py-3">Группа</th>
                  <th className="text-left font-semibold px-4 py-3">Заказ №</th>
                  <th className="text-left font-semibold px-4 py-3">Объединено</th>
                  <th className="text-right font-semibold px-4 py-3">Вес, кг</th>
                  <th className="text-right font-semibold px-4 py-3">Объём, м³</th>
                  <th className="text-right font-semibold px-4 py-3">Паллеты</th>
                </tr>
              </thead>
              <tbody>
                {collapsed.map((g) => (
                  <tr key={g.key} className="border-t border-stone-100">
                    <td className="px-4 py-2 text-stone-700">{g.store || <span className="text-rose-600">— не выбран —</span>}</td>
                    <td className="px-4 py-2 text-stone-600">{g.category || <span className="text-rose-600">—</span>}</td>
                    <td className="px-4 py-2 font-mono">{g.order}</td>
                    <td className="px-4 py-2 text-xs text-stone-500">{g.count > 1 ? `${g.count} заказа: ${g.orders.join(", ")}` : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono text-stone-600">{g.weight}</td>
                    <td className="px-4 py-2 text-right font-mono text-stone-600">{g.volume}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold text-stone-900">{g.pallets}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-stone-200 bg-stone-50">
                  <td colSpan={4} className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-stone-500">Итого</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(totalWeight * 100) / 100}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{Math.round(collapsed.reduce((s, g) => s + g.volume, 0) * 100) / 100}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-stone-900">{totalPallets}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {!submitted && (
        <div className="flex justify-end">
          <button onClick={onSubmit} className={`flex items-center gap-2 ${a.bg} text-white text-sm font-semibold px-5 py-2.5 rounded-lg hover:opacity-90 transition-opacity shadow-sm`}>
            <Send size={15} /> Отправить в транспортный отдел
          </button>
        </div>
      )}
    </div>
  );
}
