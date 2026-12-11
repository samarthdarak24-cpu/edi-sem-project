import { Router } from "express";
import { prisma } from "../index.js";
import { verifySessionToken } from "../lib/session-token.js";
import {
  generateWithFunctions,
  getGeminiModels,
  isGeminiConfigured,
  simpleGemini,
  type GeminiFunction,
} from "../services/gemini.js";
import { generateAssistantResponse, isAiConfigured } from "../services/ai.service.js";
import { fpoScopeIds } from "./fpoModule.js";

const router = Router();

const ASSISTANT_NAME = "Saathi";
const BUSINESS_NAME = "Farmilink Saathi";

// Sanity ceiling for a spoken price: catches ×1000 mis-hearings (₹5,000 heard
// as ₹50,00,000) before they create a listing no buyer will ever buy.
const MAX_SPOKEN_PRICE = 1_000_000;

// Only an explicitly rejected API key is cached for the life of the process.
// Quota exhaustion (429) and model errors MUST NOT disable Gemini permanently:
// quotas are per model and are often restored the next day or by rotating to
// one of the fallback models in getGeminiModels().
let geminiKeyRejected = false;

// ─── In-app pages the assistant can navigate to (multi-tenant, role-agnostic) ──
const PAGES: Record<string, string> = {
  home: "/",
  marketplace: "/marketplace",
  "farmer-dashboard": "/farmer/dashboard",
  "fpo-dashboard": "/fpo/dashboard",
  "buyer-dashboard": "/buyer/dashboard",
  "farmer-produce": "/farmer/produce",
  "farmer-orders": "/farmer/orders",
  "farmer-ai-insights": "/farmer/ai-insights",
  "farmer-demand": "/farmer/demand",
  "farmer-price": "/farmer/price",
  "farmer-quality": "/farmer/quality-verify",
  "farmer-schemes": "/farmer/schemes",
  "farmer-settings": "/farmer/settings",
  "buyer-orders": "/buyer/orders",
  "buyer-suppliers": "/buyer/suppliers",
  "buyer-procurement": "/buyer/procurement",
  traceability: "/traceability",
  login: "/login",
  register: "/register",
  howitworks: "/how-it-works",
  about: "/about",
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  mr: "Marathi",
  gu: "Gujarati",
};

function sanitize(text: string): string {
  return text.replace(/\[NAVIGATE(?::|_PATH:)\s*[^\]]+\]/gi, "").trim();
}

// ─── Resolve the acting user (farmer/buyer) from an optional token ──────────────
interface Ctx {
  userId: string | null;
  farmerId: string | null;
  buyerId: string | null;
  fpoId: string | null;
  role: "FARMER" | "BUYER" | "FPO" | "GUEST";
  name: string;
}

async function resolveContext(token?: string): Promise<Ctx> {
  // Identity comes ONLY from a verified session token (Authorization header).
  // Previously a caller-supplied userId in the body was accepted, and with no
  // token at all the assistant silently operated as the first seeded farmer
  // ("Demo Farmer") — unauthenticated order reads and CRUD on a real
  // farmer's listings (audit S5). Anonymous callers now get a GUEST context
  // with no private data scope; CRUD handlers already refuse guests.
  if (token && typeof token === "string" && token.length > 4) {
    const verifiedUid = verifySessionToken(token);
    if (verifiedUid) {
      const user = await prisma.user.findUnique({ where: { id: verifiedUid } });
      if (user) {
        if (user.role === "FPO") {
          return { userId: user.id, farmerId: null, buyerId: null, fpoId: user.id, role: "FPO", name: user.name };
        }
        const farmer = await prisma.farmerProfile.findUnique({ where: { userId: user.id } });
        if (farmer) {
          return { userId: user.id, farmerId: farmer.id, buyerId: null, fpoId: null, role: "FARMER", name: user.name };
        }
        const buyer = await prisma.buyer.findFirst({
          where: { OR: [{ email: user.email }, { email: user.id }] },
        });
        if (buyer) {
          return { userId: user.id, farmerId: null, buyerId: buyer.id, fpoId: null, role: "BUYER", name: user.name };
        }
        return { userId: user.id, farmerId: null, buyerId: null, fpoId: null, role: "GUEST", name: user.name };
      }
    }
  }
  return { userId: null, farmerId: null, buyerId: null, fpoId: null, role: "GUEST", name: "Guest" };
}

function bearerToken(req: { headers: Record<string, unknown> }): string | undefined {
  const auth = String(req.headers.authorization || "");
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : undefined;
}

// ─── CRUD action handlers (executed by Gemini function-calls) ──────────────────
async function runAction(name: string, args: Record<string, unknown>, ctx: Ctx): Promise<string> {
  switch (name) {
    case "createProduce": {
      let effectiveFarmerId = ctx.farmerId;
      let effectiveFpoId: string | undefined;
      if (ctx.role === "FPO") {
        const scopeIds = await fpoScopeIds(ctx.userId!);
        const member = await prisma.produceListing.findFirst({
          where: { fpoId: { in: scopeIds } },
          select: { farmerId: true },
        });
        if (!member) return "Add a member farmer with stock before listing FPO produce.";
        effectiveFarmerId = member.farmerId;
        effectiveFpoId = ctx.userId!;
      }
      if (!effectiveFarmerId) return "You need to be logged in as a farmer or FPO to list produce.";
      const cropName = String(args.cropName || "").trim();
      if (!cropName) return "Please tell me the crop name to list.";
      const crops = await prisma.crop.findMany({ where: { name: { contains: cropName } } });
      let crop = crops.find((c) => c.name.toLowerCase() === cropName.toLowerCase());
      if (!crop) {
        crop = await prisma.crop.create({
          data: { name: cropName, category: "General", unit: "qtl" },
        });
      }
      const quantity = Number(args.quantity) || 0;
      const expectedPrice = Number(args.expectedPrice) || 0;
      if (!(expectedPrice > 0)) return "Please tell me the price per quintal in rupees.";
      if (expectedPrice > MAX_SPOKEN_PRICE) {
        return `That price, rupees ${expectedPrice}, looks too high — did you mean the total value for the whole lot? Please confirm the price per quintal.`;
      }
      const listing = await prisma.produceListing.create({
        data: {
          farmerId: effectiveFarmerId,
          ...(effectiveFpoId ? { fpoId: effectiveFpoId } : {}),
          cropId: crop.id,
          cropName,
          quantity,
          availableQuantity: quantity,
          unit: "qtl",
          expectedPrice,
          qualityGrade: String(args.qualityGrade || "A"),
          location: String(args.location || "Farm"),
          harvestDate: args.harvestDate ? String(args.harvestDate) : new Date().toISOString().slice(0, 10),
          status: "ACTIVE",
          images: "[]",
          createdAt: new Date().toISOString(),
        },
      });
      return `Created a new listing (ID ${listing.id}) for ${quantity} quintal of ${cropName} at rupees ${expectedPrice} per quintal.`;
    }

    case "listMyProduce": {
      if (!ctx.farmerId && ctx.role !== "FPO") return "Please log in as a farmer or FPO to see your listings.";
      const listings = await prisma.produceListing.findMany({
        where: ctx.role === "FPO"
          ? { fpoId: { in: await fpoScopeIds(ctx.userId!) } }
          : { farmerId: ctx.farmerId! },
        orderBy: { createdAt: "desc" },
        take: 12,
      });
      if (!listings.length) return "You have no produce listings yet. Ask me to create one.";
      return (
        "Your current listings: " +
        listings
          .map((l) => `${l.cropName} ${l.quantity} quintal at rupees ${l.expectedPrice} (${l.status})`)
          .join("; ")
      );
    }

    case "updateProduce": {
      if (!ctx.farmerId && ctx.role !== "FPO") return "Please log in as a farmer or FPO to update listings.";
      const listing = await findListing(ctx, args);
      if (!listing) return "I could not find that listing to update.";
      const update: Record<string, unknown> = {};
      if (args.quantity != null) update.quantity = Number(args.quantity);
      if (args.expectedPrice != null) {
        const p = Number(args.expectedPrice);
        if (!(p > 0) || p > MAX_SPOKEN_PRICE) {
          return `That price, rupees ${p}, looks too high — please confirm the price per quintal.`;
        }
        update.expectedPrice = p;
      }
      if (args.qualityGrade != null) update.qualityGrade = String(args.qualityGrade);
      if (args.status != null) update.status = String(args.status);
      if (args.availableQuantity != null) update.availableQuantity = Number(args.availableQuantity);
      await prisma.produceListing.update({ where: { id: listing.id }, data: update });
      return `Updated your ${listing.cropName} listing.`;
    }

    case "deleteProduce": {
      if (!ctx.farmerId && ctx.role !== "FPO") return "Please log in as a farmer or FPO to delete listings.";
      const listing = await findListing(ctx, args);
      if (!listing) return "I could not find that listing to delete.";
      if (ctx.role !== "FPO" && listing.farmerId !== ctx.farmerId) return "You are not authorised to delete that listing.";
      await prisma.produceListing.delete({ where: { id: listing.id } });
      return `Deleted your ${listing.cropName} listing.`;
    }

    case "listMyOrders": {
      if (!ctx.farmerId && !ctx.buyerId && ctx.role !== "FPO") return "Please log in to view orders.";
      const where: Record<string, unknown> = ctx.role === "FPO"
        ? { items: { some: { listing: { fpoId: { in: await fpoScopeIds(ctx.userId!) } } } } }
        : ctx.farmerId
          ? { farmerId: ctx.farmerId }
          : { buyerId: ctx.buyerId! };
      const orders = await prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 12,
        include: { buyer: true, items: true },
      });
      if (!orders.length) return "You have no orders yet.";
      return (
        "Your recent orders: " +
        orders
          .map((o) => `${o.orderNumber} status ${o.status} amount rupees ${o.totalAmount}`)
          .join("; ")
      );
    }

    case "getMandiPrices": {
      const where: Record<string, unknown> = {};
      if (args.crop) {
        // Match singular/plural-insensitively ("tomatoes" -> Tomato) instead of
        // a raw contains() that returned no rows for plural spoken forms.
        const raw = String(args.crop).toLowerCase();
        const stem = raw.replace(/(oes|es|s)$/, "");
        const allCrops = await prisma.crop.findMany({ select: { id: true, name: true } });
        const hit = allCrops.find((c) => {
          const n = c.name.toLowerCase();
          return n === stem || n.includes(stem) || stem.includes(n);
        });
        if (hit) where.cropId = hit.id;
        else where.crop = { name: { contains: String(args.crop) } };
      }
      const prices = await prisma.marketPrice.findMany({
        where,
        include: { crop: true, market: true },
        orderBy: { date: "desc" },
        take: 8,
      });
      if (!prices.length) return "No mandi prices are available right now.";
      return (
        "Latest mandi prices: " +
        prices
          .map(
            (p) =>
              `${p.crop?.name || "crop"} rupees ${p.modalPrice} per ${p.unit || "quintal"} at ${
                p.market?.name || "market"
              }`
          )
          .join("; ")
      );
    }

    case "getMyInventory": {
      const where: Record<string, unknown> | null = ctx.role === "FPO"
        ? { fpoId: { in: await fpoScopeIds(ctx.userId!) }, status: "ACTIVE" }
        : ctx.farmerId
          ? { farmerId: ctx.farmerId, status: "ACTIVE" }
          : null;
      if (!where) return "Please log in to see your available stock.";
      const listings = await prisma.produceListing.findMany({
        where: where as any,
        select: { cropName: true, availableQuantity: true, unit: true },
      });
      if (!listings.length) return "You have no available stock right now.";
      const byCrop = new Map<string, number>();
      for (const l of listings) {
        const u = String(l.unit ?? "kg").toLowerCase();
        const factor = u.includes("qtl") || u.includes("quintal") ? 100 : u.includes("ton") ? 1000 : 1;
        byCrop.set(l.cropName, (byCrop.get(l.cropName) ?? 0) + l.availableQuantity * factor);
      }
      const total = [...byCrop.values()].reduce((s, v) => s + v, 0);
      const parts = [...byCrop.entries()].map(([crop, kg]) => `${crop} ${Math.round(kg).toLocaleString("en-IN")} kg`);
      return `Available stock: ${parts.join("; ")}. Total ${Math.round(total).toLocaleString("en-IN")} kg.`;
    }

    default:
      return `Unknown action: ${name}.`;
  }
}

async function findListing(ctx: Ctx, args: Record<string, unknown>) {
  const scopeWhere = async (): Promise<Record<string, unknown> | null> => {
    if (ctx.role === "FPO") return { fpoId: { in: await fpoScopeIds(ctx.userId!) } };
    if (ctx.farmerId) return { farmerId: ctx.farmerId };
    return null;
  };
  if (args.listingId) {
    const listing = await prisma.produceListing.findUnique({ where: { id: String(args.listingId) } });
    if (!listing) return null;
    const where = await scopeWhere();
    if (!where) return null;
    if ("fpoId" in where) return listing.fpoId && (where.fpoId as { in: string[] }).in.includes(listing.fpoId) ? listing : null;
    return listing.farmerId === (where as { farmerId: string }).farmerId ? listing : null;
  }
  if (args.cropName) {
    const where = await scopeWhere();
    if (!where) return null;
    const listings = await prisma.produceListing.findMany({ where: where as any });
    return (
      listings.find((l) => l.cropName.toLowerCase() === String(args.cropName).toLowerCase()) || null
    );
  }
  return null;
}

// ─── System prompt ─────────────────────────────────────────────────────────────
function buildSystemPrompt(ctx: Ctx, languageName: string): string {
  const pageKeys = Object.keys(PAGES).join(", ");
  return `You are ${ASSISTANT_NAME}, the friendly multilingual voice assistant for ${BUSINESS_NAME}, an agricultural marketplace that connects farmers, FPOs and buyers across India.
The current user is a ${ctx.role} named ${ctx.name}.
Always reply in ${languageName}. If the user speaks or writes in Hindi, Marathi, Gujarati or English, respond in that same language.
You can perform real actions for the user using the provided functions:
- createProduce: list new crops for sale (give cropName, quantity in quintals, expectedPrice in rupees)
- listMyProduce: show the user's produce listings
- updateProduce: change price/quantity/grade of a listing (identify by cropName or listingId)
- deleteProduce: remove a listing (identify by cropName or listingId)
- listMyOrders: show the user's orders
- getMandiPrices: show current market (mandi) prices, optionally for a crop
After a create/update/delete, give a short spoken confirmation of the result.
If the user asks to open or go to a page in the app, end your reply with [NAVIGATE: page-key]. Available page keys: ${pageKeys}.
Keep replies short, warm and conversational because they will be read aloud by text-to-speech. Avoid markdown, bullet lists, hashtags and emojis. If you are unsure, suggest the relevant page.`;
}

function buildContents(history: { role: string; text?: string }[], message: string) {
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const h of (history || []).slice(-12)) {
    const text = h.text ? sanitize(String(h.text)) : "";
    if (!text) continue;
    const role = h.role === "assistant" ? "model" : "user";
    contents.push({ role, parts: [{ text }] });
  }
  contents.push({ role: "user", parts: [{ text: message }] });
  return contents;
}

// ─── Live provider chain ───────────────────────────────────────────────────────
// Gemini is tried first (with per-model rotation for quota exhaustion), then
// aihubmix, then the local rule-based handler. Every path returns the same
// shape so the route can tell the UI whether the answer was live or offline.

interface ChatAnswer {
  reply: string;
  navigateTo: string | null;
  mode: "live-gemini" | "live-aihubmix" | "offline";
  provider: string;
  model?: string;
  error?: string;
}

function buildAssistantFunctions(): GeminiFunction[] {
  return [
    {
      name: "createProduce",
      description: "Create a new produce listing for the farmer (crop for sale).",
      parameters: {
        type: "object",
        properties: {
          cropName: { type: "string", description: "Name of the crop, e.g. Tomato" },
          quantity: { type: "number", description: "Quantity in quintals" },
          expectedPrice: { type: "number", description: "Expected price per quintal in rupees" },
          qualityGrade: { type: "string", description: "Quality grade A/B/C" },
          location: { type: "string", description: "Where the produce is located" },
          harvestDate: { type: "string", description: "Harvest date YYYY-MM-DD" },
        },
        required: ["cropName", "quantity", "expectedPrice"],
      },
    },
    {
      name: "listMyProduce",
      description: "List the farmer's current produce listings.",
      parameters: { type: "object", properties: {} },
    },
    {
      name: "updateProduce",
      description: "Update an existing produce listing's price/quantity/grade/status.",
      parameters: {
        type: "object",
        properties: {
          listingId: { type: "string" },
          cropName: { type: "string" },
          quantity: { type: "number" },
          expectedPrice: { type: "number" },
          qualityGrade: { type: "string" },
          status: { type: "string" },
        },
      },
    },
    {
      name: "deleteProduce",
      description: "Delete a produce listing by cropName or listingId.",
      parameters: {
        type: "object",
        properties: { listingId: { type: "string" }, cropName: { type: "string" } },
      },
    },
    {
      name: "listMyOrders",
      description: "List the user's orders.",
      parameters: { type: "object", properties: {} },
    },
    {
      name: "getMandiPrices",
      description: "Get current mandi/market prices, optionally for a crop.",
      parameters: {
        type: "object",
        properties: { crop: { type: "string", description: "Optional crop name" } },
      },
    },
    {
      name: "getMyInventory",
      description: "Show the caller's currently available stock by crop, in kilograms.",
      parameters: { type: "object", properties: {} },
    },
  ];
}

function isQuotaError(message: string): boolean {
  return /429|quota|resource_exhausted|rate.?limit/i.test(message);
}

function isRejectedKey(message: string): boolean {
  return /401|403|PERMISSION_DENIED|API key not valid|API_KEY_INVALID|denied access/i.test(message);
}

async function answerChat(
  message: string,
  ctx: Ctx,
  lang: string,
  history: { role: string; text?: string }[]
): Promise<ChatAnswer> {
  const systemInstruction = buildSystemPrompt(ctx, LANGUAGE_NAMES[lang] || "English");
  const contents = buildContents(history, message);
  const functions = buildAssistantFunctions();
  const errors: string[] = [];

  if (isGeminiConfigured() && !geminiKeyRejected) {
    for (const model of getGeminiModels()) {
      try {
        const reply = await generateWithFunctions({
          systemInstruction,
          contents,
          functions,
          onFunctionCall: (name, args) => runAction(name, args, ctx),
          model,
        });
        if (reply && reply.trim()) {
          return { reply: reply.trim(), navigateTo: null, mode: "live-gemini", provider: "gemini", model };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${model}: ${msg}`);
        console.warn(`[voice-assistant] Gemini ${model} function-calling failed: ${msg}`);
        // A 429 is per-model. A second call to the same model only burns the
        // remaining quota; move on to the next model instead.
        if (!isQuotaError(msg)) {
          try {
            const reply = await simpleGemini(systemInstruction, message, model);
            if (reply && reply.trim()) {
              return { reply: reply.trim(), navigateTo: null, mode: "live-gemini", provider: "gemini", model };
            }
          } catch (textErr: unknown) {
            const textMsg = textErr instanceof Error ? textErr.message : String(textErr);
            errors.push(`${model} (text): ${textMsg}`);
            console.warn(`[voice-assistant] Gemini ${model} text completion failed: ${textMsg}`);
          }
        }
      }
    }
    // Only an invalid/revoked key is worth caching. Quota and transient errors
    // must be retried on the next message.
    if (errors.length > 0 && errors.every(isRejectedKey)) geminiKeyRejected = true;
  }

  if (isAiConfigured()) {
    try {
      const aiReply = await generateAssistantResponse(message, ctx.role, {
        lang: String(lang),
        name: ctx.name,
      });
      if (aiReply && aiReply.trim() && aiReply !== "__AI_UNAVAILABLE__") {
        return { reply: aiReply.trim(), navigateTo: null, mode: "live-aihubmix", provider: "aihubmix" };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`aihubmix: ${msg}`);
      console.warn(`[voice-assistant] aihubmix failed: ${msg}`);
    }
  }

  const fb = await ruleBasedHandler(message, ctx, String(lang));
  return {
    ...fb,
    mode: "offline",
    provider: "rule-based",
    error: errors.length ? errors.slice(-2).join(" | ") : undefined,
  };
}

// ─── Rule-based fallback (no Gemini key) ────────────────────────────────────────
// Localised so the offline assistant still answers in the caller's language —
// Gemini handles localisation when a key is present, but the fallback used to
// reply in English regardless of `lang`.
const NO_KEY_REPLY_BY_LANG: Record<string, string> = {
  en: "I'm running in offline demo mode without an AI key, so I can handle direct commands like 'list my produce', 'list my orders', 'show mandi prices', 'create tomato 500 quintal 2800 rupees', 'update price of onion to 3000', or 'delete my potato listing'. Add a Gemini API key for full conversational help.",
  hi: "मैं बिना AI कुंजी के ऑफ़लाइन डेमो मोड में चल रहा हूँ, इसलिए मैं सीधे निर्देश संभाल सकता हूँ — जैसे 'मेरी फसल दिखाओ', 'मेरे ऑर्डर दिखाओ', 'मंडी भाव दिखाओ', 'टमाटर 500 क्विंटल 2800 रुपये बनाओ', 'प्याज का भाव 3000 करो', या 'मेरी आलू लिस्टिंग हटाओ'। पूरी बातचीत के लिए Gemini API कुंजी जोड़ें।",
  mr: "मी AI की शिवाय ऑफलाइन डेमो मोडमध्ये चालत आहे, त्यामुळे मी थेट आदेश हाताळू शकतो — जसे 'माझे पीक दाखवा', 'माझ्या ऑर्डर दाखवा', 'मंडी भाव दाखवा', 'टोमॅटो 500 क्विंटल 2800 रुपये तयार करा', 'कांद्याचा भाव 3000 करा', किंवा 'माझी बटाटा लिस्टिंग काढा'. पूर्ण संभाषणासाठी Gemini API की जोडा.",
};

/** Offline "no AI key" notice in the requested language (falls back to English). */
function noKeyReply(lang: string): string {
  return NO_KEY_REPLY_BY_LANG[String(lang || "en").toLowerCase()] ?? NO_KEY_REPLY_BY_LANG.en;
}

const COMMON_CROPS = [
  "tomato","onion","potato","wheat","rice","mango","banana","apple","cotton","sugarcane",
  "groundnut","peanut","chilli","chili","brinjal","eggplant","cabbage","cauliflower","carrot",
  "beans","soybean","maize","corn","grapes","pomegranate","guava","papaya","lemon","lime",
  "garlic","ginger","turmeric",
];

async function detectCrop(m: string): Promise<string | null> {
  const CROP_ALIASES: [RegExp, string][] = [
    [/(टमाटर|टोमॅटो)/, "Tomato"],
    [/(प्याज|कांदा)/, "Onion"],
    [/(आलू|बटाटा)/, "Potato"],
    [/(गेहूं|गेहूँ|गहू)/, "Wheat"],
    [/(सोयाबीन)/, "Soybean"],
    [/(अंगूर|द्राक्षे)/, "Grapes"],
    [/(अनार|डाळिंब)/, "Pomegranate"],
    [/(केला|केळी)/, "Banana"],
    [/(कपास|कापूस)/, "Cotton"],
    [/(धान|तांदूळ)/, "Rice"],
  ];
  for (const [re, name] of CROP_ALIASES) {
    if (re.test(m)) return name;
  }
  try {
    const crops = await prisma.crop.findMany({ select: { name: true } });
    for (const c of crops) {
      if (m.includes(c.name.toLowerCase())) return c.name;
    }
  } catch {
    /* ignore */
  }
  for (const c of COMMON_CROPS) {
    if (m.includes(c)) return c.charAt(0).toUpperCase() + c.slice(1);
  }
  return null;
}

function extractNumbers(m: string): number[] {
  return (m.match(/\d+(\.\d+)?/g) || []).map(Number);
}

// Map a free-text navigation request ("open marketplace", "go to my orders",
// "show me the dashboard") to one of the known in-app page keys.
const NAV_KEYWORDS: [RegExp, string][] = [
  [/(traceab|track)/i, "traceability"],
  [/(market|bazar|बाज़ार|मंडी)/i, "marketplace"],
  [/(produce|listing|crop|harvest|फसल)/i, "farmer-produce"],
  [/(order|ऑर्डर|खरीदारी)/i, "farmer-orders"],
  [/(supplier|विक्रेता)/i, "buyer-suppliers"],
  [/(procure|procurement|खरीद)/i, "buyer-procurement"],
  [/(demand|मांग)/i, "farmer-demand"],
  [/(price|rate|मूल्य|दाम)/i, "farmer-price"],
  [/(quality|गुणवत्ता)/i, "farmer-quality"],
  [/(scheme|सरकारी|योजना)/i, "farmer-schemes"],
  [/(dashboard|डैशबोर्ड)/i, "farmer-dashboard"],
  [/(login|लॉगिन)/i, "login"],
  [/(register|sign\s*up|साइन\s*अप)/i, "register"],
  [/(home|मुख्य)/i, "home"],
];

function detectNavTarget(m: string): { key: string; label: string } | null {
  for (const [re, key] of NAV_KEYWORDS) {
    if (re.test(m)) return { key, label: key.replace(/^farmer-|^buyer-/, "") };
  }
  return null;
}

// Pull a brand-new crop name out of a "create <crop> <number>..." command, even
// when the crop is NOT in the DB or COMMON_CROPS — createProduce creates it on the fly.
// Returns null when no plausible crop word precedes the first quantity number.
function extractNewCrop(m: string): string | null {
  const mm = m.match(
    /(?:add|create|new|sell|post|list)\s+(?:a\s+|an\s+|some\s+|new\s+)?([a-z][a-z\-]*)\s+\d+/i
  );
  if (!mm) return null;
  const w = mm[1].toLowerCase();
  if (["produce", "listing", "crop", "quintal", "kg", "qtl"].includes(w)) return null;
  return mm[1].charAt(0).toUpperCase() + mm[1].slice(1);
}

async function ruleBasedHandler(
  message: string,
  ctx: Ctx,
  lang = "en"
): Promise<{ reply: string; navigateTo: string | null }> {
  const m = message.toLowerCase();
  let reply = "";
  let navigateTo: string | null = null;

  const finish = (text: string, nav?: string | null): { reply: string; navigateTo: string | null } => {
    const navMatch = text.match(/\[NAVIGATE:\s*([^\]]+)\]/i);
    if (navMatch) {
      const key = navMatch[1].trim().toLowerCase();
      navigateTo = PAGES[key] || (key.startsWith("/") ? key : null);
      text = text.replace(navMatch[0], "").trim();
    } else if (nav) {
      navigateTo = nav;
    }
    return { reply: text, navigateTo };
  };

  // Friendly responses for common non-CRUD chatter so the offline assistant
  // doesn't feel broken when no LLM key is usable.
  if (/^(hi|hello|hey|namaste|नमस्ते|हैलो|good (morning|evening|afternoon))\b/i.test(m.trim())) {
    return finish(
      `Namaste ${ctx.name}! I'm ${ASSISTANT_NAME}, your farming assistant. I can list your produce and orders, create or update listings, check mandi prices, and open pages for you. Try saying "show my produce" or "create tomato 50 quintal 2800 rupees".`
    );
  }
  if (/how.*(are|r).*(you|u)|hows it going|what.?s up/i.test(m)) {
    return finish(`I'm doing well, thank you! I'm ${ASSISTANT_NAME}, your farming assistant. Ask me about mandi prices, your produce listings, orders, or government schemes.`);
  }
  if (/(help|what can you do|how.*work)/i.test(m)) {
    return finish(noKeyReply(lang));
  }
  if (/(thank|धन्यवाद|thanks|dhanyavaad)/i.test(m)) {
    return finish("You're always welcome! Let me know if you need anything else for your farm.");
  }
  if (/my.*(transaction|order|sales|earning|payment)/i.test(m)) {
    return finish(await runAction("listMyOrders", {}, ctx));
  }

  // DELETE  (checked before LIST so "delete my X listing" is not swallowed by the list matcher)
  if (/(delete|remove)/.test(m)) {
    const crop = await detectCrop(m);
    if (crop) return finish(await runAction("deleteProduce", { cropName: crop }, ctx));
    return finish("Tell me which crop listing to delete.");
  }

  // UPDATE price
  if (/(update|change|set).*(price|rate)/.test(m)) {
    const crop = await detectCrop(m);
    const nums = extractNumbers(m);
    if (crop && nums.length) {
      return finish(await runAction("updateProduce", { cropName: crop, expectedPrice: nums[0] }, ctx));
    }
    return finish("Tell me the crop and the new price to update.");
  }

  // CREATE  (accepts arbitrary crop names via extractNewCrop so the crop is created on the fly)
  // Triggered by create/add/sell/post/new verbs. We do NOT require the literal words
  // "produce/crop/listing" so that "create tomato 50 quintal 2800 rupees" also works.
  // "list" is intentionally NOT a create-verb here — it collides with the "list my produce" read intent.
  if (/(^|\s)(add|create|new|sell|post)(\s|$)/.test(m)) {
    const crop = (await detectCrop(m)) || extractNewCrop(m);
    const nums = extractNumbers(m);
    if (crop && nums.length) {
      const quantity = nums[0] || 0;
      const expectedPrice = nums[1] || nums[0] || 0;
      const res = await runAction(
        "createProduce",
        { cropName: crop, quantity, expectedPrice, location: "Farm" },
        ctx
      );
      return finish(`${res} [NAVIGATE: farmer-produce]`);
    }
    return finish("Tell me the crop, quantity and price to create a listing. [NAVIGATE: farmer-produce]");
  }

  // LIST orders
  if (/(order|ऑर्डर)/i.test(m) && /(list|show|view|my|दिखाओ|दाखवा|बताओ)/i.test(m)) {
    return finish(await runAction("listMyOrders", {}, ctx));
  }

  // INVENTORY / available stock (incl. Hindi/Marathi phrasing)
  if (/(inventory|stock|available stock|किती माल|माल उपलब्ध|स्टॉक|माझा माल|मेरा स्टॉक|उपलब्ध माल)/i.test(m)) {
    return finish(await runAction("getMyInventory", {}, ctx));
  }

  // LIST produce/listings
  if (/(list|show|view|my).*(produce|listing|crop)|what.*listed/i.test(m)) {
    return finish(await runAction("listMyProduce", {}, ctx));
  }

  // MANDI prices
  if (/mandi|market price|price.*(today|now)|crop price|price of|भाव|दाम|किंमत/i.test(m)) {
    const detected = await detectCrop(m);
    const cropMatch = m.match(/price of\s+([a-z]+)/) || m.match(/for\s+([a-z]+)/);
    return finish(await runAction("getMandiPrices", { crop: detected ?? (cropMatch ? cropMatch[1] : undefined) }, ctx));
  }

  if (/(go to|open|navigate|take me|show me|visit|launch)/.test(m)) {
    const target = detectNavTarget(m);
    if (target) {
      const path = PAGES[target.key];
      return finish(`Opening ${target.label}. [NAVIGATE: ${target.key}]`);
    }
  }
  if (/(dashboard|डैशबोर्ड)/.test(m)) {
    return finish("Opening your dashboard. [NAVIGATE: farmer-dashboard]");
  }

  return finish(noKeyReply(lang));
}

// ─── Routes ────────────────────────────────────────────────────────────────────

// GET /api/assistant/message -> public config the widget loads on boot
router.get("/message", async (_req, res) => {
  res.json({
    success: true,
    assistant: {
      assistantName: ASSISTANT_NAME,
      businessName: BUSINESS_NAME,
      tone: "friendly",
      theme: "farm",
      voiceEnabled: true,
      navigationEnabled: true,
      supportedLanguages: ["en", "hi", "mr", "gu"],
      pages: Object.keys(PAGES),
    },
  });
});

// POST /api/assistant/message -> main conversational + CRUD endpoint (frontend calls this)
router.post("/message", async (req, res) => {
  try {
    const body = req.body || {};
    // Accept both `message` (canonical) and `text` (frontend/legacy alias).
    // The mismatch used to make every live request 400 and silently route the
    // widget into the offline mock dispatcher.
    const message = String(body.message || body.text || "").trim();
    if (!message) {
      return res.status(400).json({ success: false, error: "message is required" });
    }

    const lang = String(body.lang || "en");
    // Identity comes from the verified Authorization header only — body
    // userId/token are ignored (they enabled unauthenticated spoofing).
    const ctx = await resolveContext(bearerToken(req));
    const answer = await answerChat(
      message,
      ctx,
      lang,
      Array.isArray(body.conversationHistory) ? body.conversationHistory : []
    );

    let reply = answer.reply;
    let navigateTo = answer.navigateTo;
    const navMatch = reply.match(/\[NAVIGATE:\s*([^\]]+)\]/i);
    if (navMatch) {
      const key = navMatch[1].trim().toLowerCase();
      navigateTo = PAGES[key] || (key.startsWith("/") ? key : null);
      reply = reply.replace(navMatch[0], "").trim();
    }
    if (!navigateTo) {
      const pathMatch = reply.match(/\[NAVIGATE_PATH:\s*([^\]]+)\]/i);
      if (pathMatch) {
        navigateTo = pathMatch[1].trim();
        reply = reply.replace(pathMatch[0], "").trim();
      }
    }
    if (navigateTo && !navigateTo.startsWith("/")) navigateTo = "/" + navigateTo;

    res.json({
      success: true,
      reply: reply || "Sorry, I didn't catch that.",
      navigateTo,
      lang,
      assistantName: ASSISTANT_NAME,
      mode: answer.mode,
      provider: answer.provider,
      ...(answer.model ? { model: answer.model } : {}),
      ...(answer.error ? { error: answer.error } : {}),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "assistant error";
    console.error("[voice-assistant] chat error:", msg);
    res.status(500).json({
      success: false,
      error: msg,
      reply: "I'm having trouble connecting to my brain right now. Please try again in a moment.",
    });
  }
});

// GET /api/assistant/:userId -> public config the widget loads on boot
router.get("/:userId", async (_req, res) => {
  res.json({
    success: true,
    assistant: {
      assistantName: ASSISTANT_NAME,
      businessName: BUSINESS_NAME,
      tone: "friendly",
      theme: "farm",
      voiceEnabled: true,
      navigationEnabled: true,
      supportedLanguages: ["en", "hi", "mr", "gu"],
      pages: Object.keys(PAGES),
    },
  });
});

// POST /api/assistant/:userId/chat -> main conversational + CRUD endpoint
router.post("/:userId/chat", async (req, res) => {
  try {
    const body = req.body || {};
    const message = String(body.message || body.text || "").trim();
    if (!message) {
      return res.status(400).json({ success: false, error: "message is required" });
    }

    const lang = String(body.lang || "en");
    // Identity comes from the verified Authorization header only — the
    // :userId URL param and body userId are NOT trusted (spoofable).
    const ctx = await resolveContext(bearerToken(req));
    const answer = await answerChat(
      message,
      ctx,
      lang,
      Array.isArray(body.conversationHistory) ? body.conversationHistory : []
    );

    let reply = answer.reply;
    let navigateTo = answer.navigateTo;
    const navMatch = reply.match(/\[NAVIGATE:\s*([^\]]+)\]/i);
    if (navMatch) {
      const key = navMatch[1].trim().toLowerCase();
      navigateTo = PAGES[key] || (key.startsWith("/") ? key : null);
      reply = reply.replace(navMatch[0], "").trim();
    }
    if (!navigateTo) {
      const pathMatch = reply.match(/\[NAVIGATE_PATH:\s*([^\]]+)\]/i);
      if (pathMatch) {
        navigateTo = pathMatch[1].trim();
        reply = reply.replace(pathMatch[0], "").trim();
      }
    }
    if (navigateTo && !navigateTo.startsWith("/")) navigateTo = "/" + navigateTo;

    res.json({
      success: true,
      reply: reply || "Sorry, I didn't catch that.",
      navigateTo,
      lang,
      assistantName: ASSISTANT_NAME,
      mode: answer.mode,
      provider: answer.provider,
      ...(answer.model ? { model: answer.model } : {}),
      ...(answer.error ? { error: answer.error } : {}),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "assistant error";
    console.error("[voice-assistant] chat error:", msg);
    res.status(500).json({
      success: false,
      error: msg,
      reply: "I'm having trouble connecting to my brain right now. Please try again in a moment.",
    });
  }
});

export default router;
