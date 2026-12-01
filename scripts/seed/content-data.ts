/**
 * Starter website content. Only facts the owner has confirmed are stated as facts (business name and
 * address). Phone, WhatsApp, opening hours, map location, prices and testimonials are left EMPTY on
 * purpose — the site hides those blocks until the owner fills them in under Admin → Settings.
 */

export const business = {
  name: "Babar Sheikh Hardware",
  name_ur: "بابر شیخ ہارڈویئر",
  tagline: "Hardware, gas stoves, spare parts & expert repairs",
  tagline_ur: "ہارڈویئر، گیس چولہے، پرزے اور ماہر مرمت",
  description:
    "Babar Sheikh Hardware is a hardware and gas-appliance shop in Township, Lahore. We supply gas stoves, hobs, geysers, heaters, stove spare parts, gas accessories, plumbing, electrical and general hardware — and we repair gas stoves and appliances.",
  description_ur:
    "بابر شیخ ہارڈویئر ٹاؤن شپ، لاہور میں ہارڈویئر اور گیس اپلائنسز کی دکان ہے۔ گیس چولہے، ہوب، گیزر، ہیٹر، چولہے کے پرزے، گیس کا سامان، پلمبنگ، الیکٹریکل اور جنرل ہارڈویئر — اور گیس چولہوں کی مرمت۔",
  address: "Opposite Azeem Sports, Township, Lahore, Punjab, Pakistan",
  address_ur: "عظیم اسپورٹس کے سامنے، ٹاؤن شپ، لاہور، پنجاب، پاکستان",
  city: "Lahore",
  opening_hours: [],
  social: {},
  logo_height: 44,
};

export const site = {
  announcement_enabled: true,
  announcement_text: "Gas stove not working? Request a repair online and track it from your phone.",
  announcement_text_ur: "گیس چولہا خراب ہے؟ آن لائن مرمت کی درخواست دیں اور فون پر ٹریک کریں۔",
  announcement_link: "/repair",
  whatsapp_button_enabled: true,
  whatsapp_default_message: "Assalam-o-Alaikum, I have a question about your products.",
  maintenance_mode: false,
  search_engine_visible: true,
  footer_about:
    "Hardware, gas stoves, stove spare parts, geysers, heaters, plumbing and electrical supplies — plus gas stove and appliance repair — in Township, Lahore.",
  footer_about_ur: "ٹاؤن شپ، لاہور میں ہارڈویئر، گیس چولہے، پرزے، گیزر، ہیٹر، پلمبنگ اور الیکٹریکل سامان — اور گیس چولہوں کی مرمت۔",
  footer_column_titles: ["Shop", "Repair services", "Help"],
  seo_title: "Babar Sheikh Hardware — Hardware Store & Gas Stove Repair in Township, Lahore",
  seo_description:
    "Hardware shop in Township, Lahore for gas stoves, hobs, geysers, heaters, stove spare parts, gas accessories, plumbing, electrical and tools. Gas stove (chulha) repair — request a quote online.",
  repair_collection_instructions:
    "Bring your reference number when collecting your appliance. We will contact you when it is ready.",
  onboarding_completed: false,
};

// ---------------------------------------------------------------------------
// Repair services
// ---------------------------------------------------------------------------
export const serviceCategories = [
  { slug: "appliance-repairs", name: "Appliance Repairs", ur: "اپلائنس کی مرمت", sort: 1 },
  { slug: "installation-maintenance", name: "Installation & Maintenance", ur: "تنصیب اور دیکھ بھال", sort: 2 },
];

const steps = [
  { title: "Tell us the problem", text: "Submit a repair request online or bring the appliance to the shop with its model number if you have it." },
  { title: "Inspection", text: "A technician inspects the appliance to find the actual fault and the parts needed." },
  { title: "Quotation & approval", text: "You receive a quotation for parts and labour. Work starts only after you approve it." },
  { title: "Repair & safety check", text: "The repair is completed and the appliance is checked, including a gas leak test where relevant." },
  { title: "Collection", text: "We contact you when it is ready. Track progress any time with your reference number." },
];
const gasSafety =
  "Gas appliances are safety-critical. Repairs, conversions and connections must be done by a trained technician and leak-tested before use. If you smell gas: do not switch lights or appliances on or off, open windows, close the gas valve and leave the area.";

export const services = [
  { cat: "appliance-repairs", slug: "gas-stove-repair", name: "Gas Stove Repair", ur: "گیس چولہے کی مرمت", sort: 1, safety: true,
    summary: "Repair of gas stoves (chulhas) — weak or uneven flame, ignition problems, stiff or leaking knobs, burner and valve faults.",
    summary_ur: "گیس چولہے کی مرمت — کمزور شعلہ، اگنیشن کا مسئلہ، ناب اور والو کی خرابی۔",
    description: "<p>Is your <strong>gas stove</strong> giving a yellow or weak flame, failing to ignite, or are the knobs stiff? We repair single, double, three and four burner stoves — glass-top and stainless-steel.</p><h3>Common problems we check</h3><ul><li>Weak, yellow or uneven flame</li><li>Auto-ignition not sparking</li><li>Stiff, loose or broken control knobs</li><li>Gas smell near the valves (stop using the stove immediately)</li><li>Clogged burners and nozzles</li><li>Broken pan supports, glass or burner caps</li></ul><p>Genuine-fit replacement parts are matched to your stove model before fitting.</p>",
    inspection: "Bring the stove (or a clear photo and the model number when you submit the request). Mention whether it runs on Sui gas or LPG." },
  { cat: "appliance-repairs", slug: "glass-top-stove-hob-repair", name: "Glass-Top Stove & Built-in Hob Repair", ur: "گلاس ٹاپ چولہا اور ہوب کی مرمت", sort: 2, safety: true,
    summary: "Ignition modules, burners, valves, thermocouples and glass replacement for glass-top stoves and built-in hobs.",
    summary_ur: "گلاس ٹاپ چولہے اور بلٹ اِن ہوب کے اگنیشن، برنر، والو اور گلاس کی تبدیلی۔",
    description: "<p>Repairs for <strong>glass-top stoves and built-in kitchen hobs</strong>: battery and mains ignition modules, burner assemblies, gas control valves, flame-failure thermocouples and replacement glass tops.</p>",
    inspection: "For built-in hobs, share the model number and a photo of the label under the hob if possible." },
  { cat: "appliance-repairs", slug: "cooking-range-oven-repair", name: "Cooking Range & Oven Repair", ur: "کوکنگ رینج اور اوون کی مرمت", sort: 3, safety: true,
    summary: "Oven burners, thermostats, door glass and handles, igniters and hob burners on cooking ranges.",
    summary_ur: "کوکنگ رینج کے اوون برنر، تھرموسٹیٹ، شیشہ اور اگنیٹر کی مرمت۔",
    description: "<p>Repairs for <strong>cooking ranges</strong>: oven not heating, uneven baking, igniter faults, oven door glass and handle replacement, and hob burner problems.</p>",
    inspection: "Note the brand and model number from the label inside the oven door or at the back." },
  { cat: "appliance-repairs", slug: "gas-geyser-repair", name: "Gas Geyser Repair & Service", ur: "گیس گیزر کی مرمت اور سروس", sort: 4, safety: true,
    summary: "Pilot not staying lit, no hot water, thermostat and thermocouple faults, burner cleaning and leaks.",
    summary_ur: "پائلٹ بند ہونا، گرم پانی نہ آنا، تھرموسٹیٹ اور تھرموکپل کی خرابی۔",
    description: "<p>Repairs and servicing for <strong>gas geysers</strong> (instant and storage): pilot flame problems, thermostat and thermocouple replacement, burner cleaning, safety-valve replacement and leak checks.</p><p>Geysers must be installed with proper ventilation and a flue. Never run a gas geyser in a closed bathroom.</p>",
    inspection: "Tell us the geyser type (instant or storage), capacity and whether it is gas, electric or hybrid." },
  { cat: "appliance-repairs", slug: "gas-heater-repair", name: "Gas Heater Repair", ur: "گیس ہیٹر کی مرمت", sort: 5, safety: true,
    summary: "Ceramic plate replacement, valve and igniter faults and burner cleaning for gas room heaters.",
    summary_ur: "گیس ہیٹر کی پلیٹ، والو، اگنیٹر اور برنر کی مرمت۔",
    description: "<p>Repairs for <strong>gas room heaters</strong>: broken ceramic plates, valve and igniter faults, blocked burners and hose replacement. Gas heaters must only be used in ventilated rooms — carbon monoxide is deadly and has no smell.</p>",
    inspection: "Bring the heater, or describe the problem and the number of plates when submitting the request." },
  { cat: "installation-maintenance", slug: "appliance-installation", name: "Appliance Installation", ur: "اپلائنس کی تنصیب", sort: 6, safety: true,
    summary: "Professional installation of hobs, cooking ranges, geysers, kitchen hoods and gas connections, with leak testing.",
    summary_ur: "ہوب، کوکنگ رینج، گیزر، کچن ہڈ اور گیس کنکشن کی پیشہ ورانہ تنصیب۔",
    description: "<p>Correct installation keeps gas appliances safe and efficient. We install <strong>built-in hobs, cooking ranges, geysers and kitchen hoods</strong>, fit regulators, hoses and valves, and leak-test every gas connection.</p>",
    inspection: "Share the appliance type, model and a photo of the installation location." },
  { cat: "installation-maintenance", slug: "natural-gas-lpg-conversion", name: "Sui Gas / LPG Conversion", ur: "سوئی گیس / ایل پی جی کنورژن", sort: 7, safety: true,
    summary: "Conversion of suitable stoves and hobs between natural gas and LPG by changing jets and adjusting the flame.",
    summary_ur: "مناسب چولہوں اور ہوب کو سوئی گیس سے ایل پی جی یا اس کے برعکس تبدیل کرنا۔",
    description: "<p>Natural gas (Sui gas) and LPG need different burner jets. Using a stove on the wrong gas gives a dangerous, sooty or weak flame. Where the manufacturer supports it, we change the jets and adjust the appliance for the gas you use.</p>",
    inspection: "Bring the appliance and tell us which gas you want to use. Not every model can be converted." },
  { cat: "installation-maintenance", slug: "winter-maintenance", name: "Geyser & Heater Winter Service", ur: "گیزر اور ہیٹر کی سردیوں کی سروس", sort: 8, safety: true,
    summary: "Pre-winter cleaning and safety check for geysers and gas heaters so they work reliably when it gets cold.",
    summary_ur: "سردیوں سے پہلے گیزر اور ہیٹر کی صفائی اور حفاظتی جانچ۔",
    description: "<p>A <strong>service before winter</strong> keeps geysers and heaters efficient and safe: burner and pilot cleaning, thermocouple check, hose and connection inspection and a gas leak test.</p>",
    inspection: "Request the service in October–November to avoid the winter rush." },
].map((s) => ({ ...s, steps, safetyNotice: gasSafety }));

// ---------------------------------------------------------------------------
// FAQs
// ---------------------------------------------------------------------------
export const faqs = [
  { q: "Where is Babar Sheikh Hardware located?", qUr: "بابر شیخ ہارڈویئر کہاں واقع ہے؟",
    a: "We are opposite Azeem Sports in Township, Lahore.", aUr: "ہم ٹاؤن شپ، لاہور میں عظیم اسپورٹس کے سامنے ہیں۔" },
  { q: "How do I get the price of a product?", qUr: "کسی چیز کی قیمت کیسے معلوم کروں؟",
    a: "Open the product, choose the size or type you need and tap “Add to enquiry”. Send the enquiry with your name and phone number and we will reply with the current price and availability. You don't need an account.",
    aUr: "پروڈکٹ کھولیں، سائز یا قسم منتخب کریں اور “انکوائری میں شامل کریں” دبائیں۔ اپنا نام اور فون نمبر بھیجیں، ہم موجودہ قیمت بتا دیں گے۔" },
  { q: "Do you repair gas stoves (chulhas)?", qUr: "کیا آپ گیس چولہے ٹھیک کرتے ہیں؟",
    a: "Yes. Use the “Request a repair” form, describe the problem and add a photo if you can. You will get a reference number to track the repair online.",
    aUr: "جی ہاں۔ “مرمت کی درخواست” فارم بھریں اور مسئلہ بتائیں۔ آپ کو ریفرنس نمبر ملے گا جس سے آپ مرمت آن لائن ٹریک کر سکتے ہیں۔" },
  { q: "I don't know the name of the spare part I need. Can you help?", qUr: "مجھے پرزے کا نام نہیں معلوم، کیا آپ مدد کریں گے؟",
    a: "Yes. Use “Find a spare part”, upload a photo of the old part or the appliance label and tell us the brand and model. Bringing the old part to the shop is the surest way to get an exact match.",
    aUr: "جی ہاں۔ “پرزہ تلاش کریں” میں پرانے پرزے یا لیبل کی تصویر بھیجیں اور برانڈ و ماڈل بتائیں۔ پرانا پرزہ ساتھ لانا سب سے بہتر ہے۔" },
  { q: "How can I track my repair?", qUr: "میں اپنی مرمت کیسے ٹریک کروں؟",
    a: "Open “Track repair” and enter the reference number and tracking code you received when you submitted the request.",
    aUr: "“مرمت ٹریک کریں” کھولیں اور درخواست کے وقت ملنے والا ریفرنس نمبر اور ٹریکنگ کوڈ درج کریں۔" },
  { q: "Will a part fit my stove or geyser?", qUr: "کیا یہ پرزہ میرے چولہے یا گیزر میں فٹ ہوگا؟",
    a: "Parts differ between brands and models. We only confirm compatibility after checking the model number or the old part, so please share them with your enquiry.",
    aUr: "پرزے ہر برانڈ اور ماڈل میں مختلف ہوتے ہیں۔ ماڈل نمبر یا پرانا پرزہ دیکھ کر ہی تصدیق کی جاتی ہے۔" },
  { q: "Can I use a natural-gas stove on an LPG cylinder?", qUr: "کیا سوئی گیس کا چولہا سلنڈر پر چل سکتا ہے؟",
    a: "Not without conversion. Sui gas and LPG need different jets, and using the wrong ones is unsafe. Choose the correct gas type when buying, or ask us about conversion for suitable models.",
    aUr: "کنورژن کے بغیر نہیں۔ سوئی گیس اور ایل پی جی کے جیٹ مختلف ہوتے ہیں۔ خریدتے وقت درست گیس منتخب کریں یا کنورژن کے بارے میں پوچھیں۔" },
  { q: "What should I do if I smell gas?", qUr: "اگر گیس کی بو آئے تو کیا کروں؟",
    a: "Do not switch lights or appliances on or off and do not use a flame. Open doors and windows, close the gas valve or cylinder, leave the area and call your gas company's emergency line (SNGPL: 1199) or Rescue 1122.",
    aUr: "بجلی کے سوئچ نہ چھیڑیں اور آگ نہ جلائیں۔ دروازے کھڑکیاں کھولیں، گیس والو بند کریں، جگہ خالی کریں اور ایس این جی پی ایل (1199) یا ریسکیو 1122 کو فون کریں۔" },
];

// ---------------------------------------------------------------------------
// Blog / buying guides
// ---------------------------------------------------------------------------
export const blogPosts = [
  {
    slug: "how-to-choose-a-gas-stove", kind: "buying_guide",
    title: "How to Choose the Right Gas Stove for Your Kitchen", title_ur: "اپنے کچن کے لیے صحیح گیس چولہا کیسے منتخب کریں",
    excerpt: "Burners, glass or steel, auto ignition and — most importantly — Sui gas or LPG. A simple guide to buying a stove that lasts.",
    body: `<p>A gas stove is used several times a day, so it is worth choosing carefully. Here is what to check before you buy.</p>
<h2>1. Sui gas or LPG?</h2>
<p>Natural gas (Sui gas) and LPG cylinders run at different pressures and need <strong>different burner jets</strong>. Always buy the version made for the gas you use. Running a stove on the wrong gas gives a yellow, sooty or dangerously high flame.</p>
<h2>2. How many burners?</h2>
<ul><li><strong>1 burner</strong> — hostels, offices, tea corners</li><li><strong>2 burners</strong> — most small and medium families</li><li><strong>3–4 burners</strong> — large families or frequent cooking for guests</li><li><strong>Built-in hob</strong> — modern fitted kitchens (needs a counter cut-out)</li></ul>
<h2>3. Glass top or stainless steel?</h2>
<p><strong>Tempered glass</strong> looks modern and wipes clean easily but needs care with heavy pots. <strong>Stainless steel</strong> is tougher and more forgiving for daily heavy use.</p>
<h2>4. Ignition</h2>
<p>Auto ignition (piezo or battery) is convenient. Manual stoves have fewer parts to go wrong — keep a kitchen lighter handy.</p>
<h2>5. Burner quality and spare parts</h2>
<p>Brass burners hold their shape and give an even flame. Before buying, ask whether burner caps, knobs and pan supports are easy to replace — it makes the stove last years longer.</p>
<h2>6. Installation</h2>
<p>Use a good-quality gas hose with clamps, keep the hose away from heat, and have every new connection leak-tested.</p>
<p>Not sure which one fits your kitchen? Send us an enquiry with your kitchen size and gas type and we will suggest options.</p>`,
  },
  {
    slug: "gas-safety-at-home", kind: "article",
    title: "Gas Safety at Home: Habits Every Family Should Follow", title_ur: "گھر میں گیس سے حفاظت: ہر گھرانے کے لیے ضروری عادات",
    excerpt: "Gas leaks and carbon monoxide cause tragedies every winter. These simple habits keep your family safe.",
    body: `<p>Gas makes cooking and heating easy, but it must be respected. These habits protect your family.</p>
<h2>If you smell gas</h2>
<ol><li>Do <strong>not</strong> switch lights, fans or appliances on or off, and do not light a match.</li><li>Open doors and windows.</li><li>Close the gas valve or cylinder valve.</li><li>Leave the area and call your gas company's emergency line (SNGPL: 1199) or Rescue 1122.</li></ol>
<h2>Carbon monoxide: the silent danger</h2>
<p>Gas heaters and geysers burning in closed rooms produce carbon monoxide (CO), which has <strong>no smell</strong>. Never sleep with a gas heater running in a closed room, and never install a gas geyser inside a closed bathroom without a flue.</p>
<h2>Check hoses and regulators</h2>
<ul><li>Replace rubber hoses that are cracked, hard or older than recommended.</li><li>Use proper hose clamps — never tie hoses with wire or cloth.</li><li>Keep hoses away from burner heat.</li></ul>
<h2>Leave repairs to professionals</h2>
<p>Valves, regulators, thermocouples and gas connections are safety-critical. Have them repaired or replaced by a trained technician and leak-tested before use.</p>
<h2>Keep a fire extinguisher</h2>
<p>A small ABC dry-powder extinguisher in the kitchen, and knowing how to use it, can stop a small fire becoming a big one.</p>`,
  },
  {
    slug: "instant-vs-storage-geyser", kind: "buying_guide",
    title: "Instant vs Storage Geyser: Which One Should You Buy?", title_ur: "انسٹنٹ یا اسٹوریج گیزر: کون سا خریدیں؟",
    excerpt: "Instant geysers save gas; storage geysers deliver lots of hot water at once. Here is how to decide.",
    body: `<p>Choosing a geyser depends on how many people use hot water, how many bathrooms you have and the gas pressure in your area.</p>
<h2>Instant (tankless) geysers</h2>
<ul><li>Heat water only when you open the tap — <strong>lower gas use</strong>.</li><li>Compact and wall-mounted.</li><li>Best for 1–2 bathrooms and small families.</li><li>Need steady gas and water pressure to work well.</li></ul>
<h2>Storage geysers</h2>
<ul><li>Keep a tank of water hot — <strong>lots of hot water at once</strong> for several bathrooms.</li><li>Use more gas because the tank is kept warm.</li><li>Common sizes: 15, 25, 35 and 55 gallons.</li></ul>
<h2>Electric and hybrid geysers</h2>
<p>Electric geysers are useful where gas pressure is low. Hybrid geysers can switch between gas and electricity.</p>
<h2>Safety and installation</h2>
<p>Gas geysers must be installed with ventilation and a flue, outside closed bathrooms, and checked every winter. Ask us about installation and the winter service.</p>`,
  },
  {
    slug: "find-the-right-stove-spare-part", kind: "article",
    title: "How to Find the Right Spare Part for Your Stove", title_ur: "اپنے چولہے کے لیے صحیح پرزہ کیسے تلاش کریں",
    excerpt: "Burner caps, knobs and valves look similar but differ by model. Follow these steps to get an exact match first time.",
    body: `<p>Many stove parts look alike but differ in size, thread or fitting. These steps help you get the right part the first time.</p>
<h2>1. Find the model number</h2>
<p>Look for a label on the back, the bottom or under the glass top. Take a clear photo of it.</p>
<h2>2. Photograph the old part</h2>
<p>Take photos from the top and side, with a ruler or coin beside it for size.</p>
<h2>3. Measure</h2>
<ul><li><strong>Burner caps:</strong> measure the diameter in millimetres.</li><li><strong>Knobs:</strong> check the shape of the spindle hole (D-shaped, round or flat).</li><li><strong>Pan supports:</strong> measure width, length and height.</li></ul>
<h2>4. Send us the details</h2>
<p>Use our <a href="/find-a-spare-part">Find a spare part</a> form to upload the photos with your appliance brand and model. We will tell you what we have that fits.</p>
<h2>Safety-critical parts</h2>
<p>Valves, thermocouples and regulators control gas flow. Even with the correct part, have them fitted and leak-tested by a trained technician.</p>`,
  },
];

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
export const aboutBody = `<p><strong>Babar Sheikh Hardware</strong> is a hardware and gas-appliance shop located opposite Azeem Sports in Township, Lahore.</p>
<p>We supply <strong>gas stoves, built-in hobs, cooking ranges, geysers and room heaters</strong>, a wide range of <strong>stove and geyser spare parts</strong>, gas accessories, plumbing and sanitary fittings, electrical hardware, hand and power tools, and everyday general hardware such as screws, hinges, locks and fittings.</p>
<p>Alongside the shop we <strong>repair gas stoves and appliances</strong>. Request a repair online, get a reference number and track the progress from your phone.</p>
<h3>Why customers visit us</h3>
<ul><li>Stoves, spare parts, hardware and repairs in one place</li><li>Help identifying the right spare part — just bring the old one or send a photo</li><li>Quotations by enquiry — no account needed</li><li>Safety-first approach to gas appliances</li></ul>`;

export const legalPages = [
  {
    slug: "privacy-policy", title: "Privacy Policy",
    body: `<p>This policy explains what information this website collects and how it is used.</p>
<h2>Information we collect</h2>
<ul><li><strong>Enquiries and contact messages:</strong> your name, phone number, optional email and the message or products you enquire about.</li><li><strong>Repair requests:</strong> your contact details, appliance details, problem description and any photos you upload.</li><li><strong>Spare-part requests:</strong> appliance details and photos you upload.</li></ul>
<p>We do not require you to create an account and we do not sell your information.</p>
<h2>How we use it</h2>
<p>Only to respond to your enquiry, prepare quotations, carry out and track repairs and contact you about them.</p>
<h2>Storage and security</h2>
<p>Submissions are stored securely and are visible only to authorised staff. Uploaded repair photos are kept private and are not publicly accessible.</p>
<h2>Your choices</h2>
<p>You can ask us to correct or delete your information by contacting the shop.</p>
<h2>Browser storage</h2>
<p>The website stores your enquiry basket and comparison list in your own browser so they are not lost when you change pages.</p>`,
  },
  {
    slug: "terms-and-conditions", title: "Terms and Conditions",
    body: `<p>By using this website you agree to these terms.</p>
<h2>Product information</h2>
<p>We try to keep product information accurate. Photos may be illustrative. Prices and availability are confirmed only in our quotation or at the time of purchase.</p>
<h2>Enquiries and quotations</h2>
<p>Submitting an enquiry does not reserve stock or create an order. A sale is agreed only when you accept our quotation and we confirm it.</p>
<h2>Repairs</h2>
<p>Repair work starts only after you approve the quotation. Estimated completion dates may change if parts are not available.</p>
<h2>Safety</h2>
<p>Gas and electrical products should be installed by qualified technicians. Information on this site is general guidance and not a substitute for professional installation.</p>`,
  },
  {
    slug: "warranty-policy", title: "Warranty Policy",
    body: `<p>Warranty terms depend on the product and its manufacturer.</p>
<ul><li>Where a manufacturer warranty applies, its period and conditions are stated on the product page or confirmed at the time of purchase.</li><li>Please keep your invoice — it is needed for any warranty claim.</li><li>Warranty for repair work, if any, is stated on the repair quotation or invoice.</li></ul>
<p>Ask us about warranty before you buy and we will confirm it in writing on your invoice.</p>`,
  },
  {
    slug: "return-and-exchange-policy", title: "Return and Exchange Policy",
    body: `<p>Return and exchange conditions are confirmed by the shop at the time of purchase.</p>
<ul><li>Please bring the product, its original packaging and your invoice.</li><li>Spare parts should be checked against your appliance before fitting.</li><li>Gas and electrical parts that have been installed may not be returnable for safety reasons.</li></ul>
<p>If you have a problem with a purchase, contact the shop and we will help.</p>`,
  },
];
