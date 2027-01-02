/* Which market the site shows: US or India (NSE). Loaded first. Everything that differs between the two lives here: data file,
   currency, cut-offs, index and fund names, hours, holidays, theme lists and wording. The pages and the rules are shared.
   The choice comes from ?m=in or ?m=us in the address, else the last one used in this browser. */
const MKT = (() => {
  let id = new URLSearchParams(location.search).get('m');
  if (id !== 'in' && id !== 'us') { try { id = localStorage.getItem('bp.market'); } catch { id = null; } }
  id = id === 'in' ? 'in' : 'us';
  try { localStorage.setItem('bp.market', id); } catch { /* private window */ }
  // keep the address honest, so a copied link opens the same market
  const q = new URLSearchParams(location.search); if (id === 'in') q.set('m', 'in'); else q.delete('m');
  history.replaceState(null, '', location.pathname + (String(q) ? '?' + q : '') + location.hash);

  const US = {
    id: 'us', name: 'US', file: 'us.json', statusFile: 'status.json', store: 'bp.', cur: '$', loc: 'en-US', retry: 'next scheduled run',
    liquidName: 'liquid US stocks', stocksName: 'US stocks', bigCap: 'US stocks above $1B', exName: 'NYSE', rebuild: 'build_data.py',
    tz: 'America/New_York', open: 570, close: 960, noEvents: 'No Fed decisions or major US data in the next 10 trading days.',
    // symbols in the data file, and what to call them
    spx: '^GSPC', ndx: '^NDX', rut: '^RUT', dist2: '^IXIC', vix: '^VIX', rsp: 'RSP', spy: 'SPY', qqq: 'QQQ', sep: 'BTC-USD', sepName: 'Crypto & commodities', sepLong: 'BTC-USD',
    nSpx: 'S&P 500', nSpxShort: 'S&P', nNdx: 'Nasdaq 100', nNdxShort: 'Nasdaq', nRut: 'Russell 2000', nDist2: 'Nasdaq', nVix: 'VIX', nVixCheck: 'Fear gauge (VIX)',
    vixCuts: [15, 25, 30, 45, 10],                        // calm, normal and stressed upper limits, then the ends of the tile's scale
    ndxLeads: ' Nasdaq is ahead of the S&P 500, so tech and growth lead.', ndxTrails: ' Nasdaq trails the S&P 500, so tech and growth are lagging.',
    osc: {a: 'NYMO', b: 'NAMO', as: 'NYSI', bs: 'NASI', at: 'NYSE-listed', bt: 'Nasdaq-listed',
      bWeak: ' Nasdaq breadth is lagging the NYSE: growth and tech are weaker.', bStrong: ' Nasdaq breadth leads the NYSE: risk appetite is strong.'},
    cards: {VIX: '#16a34a', SPY: '#111827', QQQ: '#1d4ed8', IWM: '#0ea5e9', KOSPI: '#0f766e', BTCUSD: '#f7931a', GOLD: '#c9a227', SILVER: '#9ca3af', OILUSD: '#1f2937'},
    strip: ['SPY', 'QQQ', 'DIA', 'IWM', 'MDY', 'RSP'], comGroup: 'Commodities, bonds & crypto', comText: 'commodity, bond, dollar and crypto funds',
    etfClass: [['Index', g => g === 'Broad market'], ['Sectors', g => g === 'Sectors'], ['Commodities', (g, y) => /^Commod/.test(g) && !/^(IBIT|ETHA|TLT|UUP)$/.test(y)],
      ['Crypto', (g, y) => /^(IBIT|ETHA)$/.test(y)], ['Bonds & dollar', (g, y) => /^(TLT|UUP)$/.test(y)], ['Industries & themes', () => true]],
    secFund: {'Communication Services': 'XLC', 'Information Technology': 'XLK', Industrials: 'XLI', 'Health Care': 'XLV', Energy: 'XLE', Utilities: 'XLU', 'Real Estate': 'XLRE', Materials: 'XLB', 'Consumer Discretionary': 'XLY', 'Consumer Staples': 'XLP', Financials: 'XLF'},
    // cut-offs. `dv` is $ millions a day and `cap` $ billions in the US file
    dvMin: 20, dvMinTxt: '$20M+', dvMinOne: '$20M', pxMin: 5, adrMin: 5, megaCap: '200', megaDv: '1000', megaDvDemo: '250', megaLoose: 250, heavyDv: 5000, heavyTxt: '$5B',
    dvTxt: v => v >= 1000 ? `$${v / 1000}B` : `$${v}M`, capTxt: v => `$${v}B`, dvCol: '$M/day',
    bn: (v, fmt) => v >= 1000 ? `$${fmt(v / 1000, 1)}B` : `$${fmt(v, 0)}M`,
    tv: t => t, tickRe: /^[A-Z.]{1,6}$/, tickEg: 'Type a US ticker such as AAPL', covers: 'The site covers US stocks worth $1B+ that trade $20M+ a day',
    shortOk: () => true,
  };

  /* ---------- India theme lists. The data job reports names here that are missing from its file (pipeline/build_india.py reads this block). THEMES_IN */
  const THEMES_IN = {
    ai: {name: 'Capex & defence', title: 'Capex & defence theme', layers: [
      {k: 'Defence & shipbuilding', d: 'Aircraft, missiles, electronics and warships, driven by government orders', t: 'HAL BEL BDL MAZDOCK COCHINSHIP GRSE SOLARINDS DATAPATTNS ZENTEC PARAS APOLLO ASTRAMICRO MTARTECH MIDHANI BEML KRISHNADEF UNIMECH AEQUS AZAD DYNAMATECH PTCIL AXISCADES SDE TONBO'},
      {k: 'Railways', d: 'Track and station builders, wagons, signalling and rail finance, mostly state-owned', t: 'IRFC RVNL IRCON RITES RAILTEL CONCOR IRCTC JWL TITAGARH TEXRAIL KERNEX HBLENGINE'},
      {k: 'Power equipment & grid', d: 'Transformers, switchgear, cables and transmission lines', t: 'ABB SIEMENS ENRIN POWERINDIA GVT&D CGPOWER BHEL TARIL ATLANTAELE VOLTAMP TDPOWERSYS TRITURBINE QPOWER SHILCTECH APARINDS POLYCAB KEI RRKABEL HAVELLS FINCABLES SCHNEIDER GENUSPOWER POWERGRID ADANIENSOL KEC KPIL TECHNOE SKIPPER TRANSRAILL CUMMINSIND KIRLOSENG'},
      {k: 'Power producers & renewables', d: 'Thermal, hydro, wind and solar power companies', t: 'NTPC TATAPOWER ADANIPOWER ADANIGREEN JSWENERGY TORNTPOWER NHPC SJVN NTPCGREEN CESC NLCINDIA VEDPOWER JPPOWER RPOWER RTNPOWER SUZLON INOXWIND ACMESOLAR KPIGREEN CLEANMAX'},
      {k: 'Solar makers', d: 'Solar modules, cells, glass and pumps', t: 'WAAREEENER PREMIERENE EMMVEE VIKRAMSOLR SWSOLAR WEBELSOLAR BORORENEW WAAREERTL SHAKTIPUMP UTLSOLAR'},
      {k: 'Construction, ports & airports', d: 'Builders of roads, metros and plants, and the owners of ports and airports', t: 'LT NCC HCC NBCC AFCONS CEMPRO ENGINERSIN PNCINFRA HGINFRA KNRCON IRB DBL WABAG GMRAIRPORT ADANIPORTS JSWINFRA'},
      {k: 'Industrial machinery', d: 'Machine tools, pumps, bearings, engines and cranes', t: 'THERMAX AIAENG ELGIEQUIP JYOTICNC KIRLOSBROS KSB TIMKEN SCHAEFFLER CARBORUNIV GRINDWELL ACE BHARATFORG INOXINDIA LLOYDSENGG TEGA AJAXENGG'},
      {k: 'Electronics manufacturing', d: 'Makers of phones, boards and components under the production-linked incentive scheme', t: 'DIXON KAYNES SYRMA AVALON AMBER PGEL CENTUM NETWEB CPPLUS KRN'},
    ]},
    tech: {name: 'Banks & financials', title: 'Banks & financials theme', layers: [
      {k: 'State-owned (PSU) banks', d: 'Government-controlled banks: cheap, rate-sensitive, and they move as a block', t: 'SBIN BANKBARODA PNB CANBK UNIONBANK INDIANB BANKINDIA IOB UCOBANK CENTRALBK MAHABANK'},
      {k: 'Private banks', d: 'The large private lenders and the smaller regional and small-finance banks', t: 'HDFCBANK ICICIBANK KOTAKBANK AXISBANK INDUSINDBK FEDERALBNK IDFCFIRSTB YESBANK AUBANK BANDHANBNK RBLBANK IDBI KARURVYSYA CUB SOUTHBANK J&KBANK KTKBANK DCBBANK CSBBANK UJJIVANSFB EQUITASBNK JSFB'},
      {k: 'Power & infrastructure lenders', d: 'State-owned lenders to power, housing and renewable projects', t: 'PFC RECLTD IREDA HUDCO IFCI'},
      {k: 'Consumer & business lenders', d: 'NBFCs: vehicle, gold, consumer and small-business loans, and cards', t: 'BAJFINANCE BAJAJFINSV SHRIRAMFIN CHOLAFIN JIOFIN TATACAP HDBFS MUTHOOTFIN MANAPPURAM LTF M&MFIN SUNDARMFIN ABCAPITAL PIRAMALFIN POONAWALLA SBICARD IIFL CREDITACC FIVESTAR CGCL CHOLAHLDNG EDELWEISS'},
      {k: 'Housing finance', d: 'Home-loan companies', t: 'BAJAJHFL LICHSGFIN PNBHOUSING SAMMAANCAP HOMEFIRST AADHARHFC AAVAS APTUS CANFINHOME'},
      {k: 'Exchanges, brokers & asset managers', d: 'Earn more when markets rise and trading is heavy', t: 'BSE MCX CDSL IEX CAMS KFINTECH ANGELONE GROWW MOTILALOFS NUVAMA 360ONE ANANDRATHI HDFCAMC ICICIAMC NAM-INDIA UTIAMC ABSLAMC SBIFUNDS JMFINANCIL IIFLCAPS CRISIL'},
      {k: 'Insurance', d: 'Life, health and general insurers and the online broker', t: 'LICI SBILIFE HDFCLIFE ICICILIFE MFSL ICICIGI GICRE NIACL STARHEALTH NIVABUPA GODIGIT POLICYBZR'},
    ]},
    food: {name: 'IT & digital', title: 'IT & digital theme', layers: [
      {k: 'Large IT services', d: 'Outsourcing giants that earn in dollars: a weaker rupee and US tech spending help', t: 'TCS INFY HCLTECH WIPRO TECHM LTM'},
      {k: 'Mid-cap IT & engineering', d: 'Faster-growing IT, product engineering and back-office firms', t: 'PERSISTENT COFORGE MPHASIS HEXT LTTS TATAELXSI KPITTECH TATATECH CYIENT BSOFT SONATSOFTW ZENSARTECH MASTEK HAPPSTMNDS FSL ECLERX IKS SAGILITY INDGN NETWEB'},
      {k: 'Software & fintech', d: 'Software products, payments and data centres', t: 'OFSS PAYTM PINELABS MOBIKWIK ZAGGLE FRACTAL INTELLECT NEWGEN TANLA MAPMYINDIA RATEGAIN AURIONPRO E2E CAPILLARY AMAGI BLACKBUCK'},
      {k: 'Internet platforms', d: 'Food delivery, shopping, travel, jobs and games', t: 'ETERNAL SWIGGY MEESHO NYKAA FIRSTCRY NAUKRI JUSTDIAL INDIAMART CARTRADE URBANCO IXIGO TBOTEK NAZARA AFFLE LENSKART'},
      {k: 'Telecom & networks', d: 'Phone carriers, towers, satellite and network equipment', t: 'BHARTIARTL BHARTIHEXA IDEA INDUSTOWER TATACOMM TTML HFCL TEJASNET ITI STLTECH RAILTEL BBOX'},
      {k: 'Media & entertainment', d: 'Broadcasters, film, music and cinemas', t: 'SUNTV ZEEL PVRINOX SAREGAMA TIPSMUSIC NETWORK18 PFOCUS'},
    ]},
    rest: {name: 'Rest of market', title: 'Rest of market', auto: true, layers: []},
  };
  // END_THEMES_IN

  const IN = {
    id: 'in', name: 'India', file: 'in.json', statusFile: 'status-in.json', store: 'bp.in.', cur: '₹', loc: 'en-IN', retry: 'next scheduled run',
    liquidName: 'liquid NSE stocks', stocksName: 'liquid NSE stocks', bigCap: 'NSE stocks trading ₹25 crore+ a day', exName: 'NSE', rebuild: 'build_india.py',
    tz: 'Asia/Kolkata', open: 555, close: 930, noEvents: 'No RBI decisions or major India data in the next 10 trading days.',
    holidays: [['2026-12-25', 'Christmas: market closed'], ['2027-01-26', 'Republic Day: market closed'], ['2027-03-10', 'Id-ul-Fitr: market closed'], ['2027-03-22', 'Holi: market closed'],
      ['2027-03-26', 'Good Friday: market closed'], ['2027-04-14', 'Ambedkar Jayanti: market closed'], ['2027-04-15', 'Ram Navami: market closed'], ['2027-04-19', 'Mahavir Jayanti: market closed'],
      ['2027-05-17', 'Bakri Id: market closed'], ['2027-06-16', 'Muharram: market closed'], ['2027-10-29', 'Diwali: market closed (short evening Muhurat session)']],
    spx: 'NIFTY', ndx: 'NIFTYMIDCAP150', rut: 'NIFTYSMLCAP250', dist2: 'BANKNIFTY', vix: 'INDIAVIX', rsp: 'NIFTY50EW', spy: 'NIFTYBEES', qqq: 'BANKBEES', sep: 'USDINR', sepName: 'Rupee & commodities', sepLong: '',
    nSpx: 'Nifty 50', nSpxShort: 'Nifty', nNdx: 'Nifty Midcap 150', nNdxShort: 'Midcap 150', nRut: 'Nifty Smallcap 250', nDist2: 'Nifty Bank', nVix: 'India VIX', nVixCheck: 'Fear gauge (VIX)',
    vixCuts: [13, 18, 24, 36, 9],
    ndxLeads: ' Mid caps are ahead of the Nifty 50, so risk appetite is healthy.', ndxTrails: ' Mid caps trail the Nifty 50, so money is hiding in the largest names.',
    osc: {a: 'LMMO', b: 'SCMO', as: 'LMSI', bs: 'SCSI', at: 'Large & mid caps', bt: 'Smaller caps',
      bWeak: ' Small-cap breadth is lagging the large and mid caps: risk appetite is fading.', bStrong: ' Small-cap breadth leads the large and mid caps: risk appetite is strong.'},
    cards: {VIX: '#16a34a', NIFTY: '#111827', BANK: '#1d4ed8', IT: '#0ea5e9', SENSEX: '#0f766e', USDINR: '#7c3aed', GOLD: '#c9a227', SILVER: '#9ca3af', BRENT: '#1f2937'},
    strip: ['NIFTYBEES', 'JUNIORBEES', 'MIDCAPETF', 'HDFCSML250', 'BANKBEES', 'ITBEES'], comGroup: 'Commodities, bonds & global', comText: 'gold, silver, bond and overseas funds',
    etfClass: [['Index', g => g === 'Broad market'], ['Banks & financials', g => g === 'Banks & financials'], ['Sectors', g => g === 'Sectors'], ['Gold & silver', (g, y) => /^(GOLDBEES|SILVERBEES)$/.test(y)],
      ['Bonds & overseas', g => /^Commod/.test(g)], ['Themes', () => true]],
    secFund: {'Communication Services': 'TNIDETF', 'Information Technology': 'ITBEES', Industrials: 'MAKEINDIA', 'Health Care': 'PHARMABEES', Energy: 'OILIETF', Utilities: 'MOENERGY', 'Real Estate': 'MOREALTY', Materials: 'METALIETF', 'Consumer Discretionary': 'AUTOBEES', 'Consumer Staples': 'FMCGIETF', Financials: 'BFSI'},
    // cut-offs. `dv` is ₹ crore a day and `cap` ₹ thousand crore in the India file
    dvMin: 25, dvMinTxt: '₹25 crore+', dvMinOne: '₹25 crore', pxMin: 20, adrMin: 4, megaCap: '100', megaDv: '250', megaDvDemo: '100', megaLoose: 100, heavyDv: 300, heavyTxt: '₹300 crore',
    dvTxt: v => `₹${v} crore`, capTxt: v => v >= 100 ? `₹${v / 100} lakh crore` : `₹${(v * 1000).toLocaleString('en-IN')} crore`, dvCol: '₹ crore/day',
    bn: (v, fmt) => `₹${Math.round(v).toLocaleString('en-IN')} cr`,
    tv: t => ({USDINR: 'FX_IDC:USDINR', 'GC=F': 'COMEX:GC1!', 'BZ=F': 'ICEEUR:BRN1!', NIFTY50EW: 'NSE:NIFTY50EQUALWEIGHT'})[t] ?? 'NSE:' + t.replace(/[&-]/g, '_'),
    tickRe: /^[A-Z0-9.&-]{1,12}$/, tickEg: 'Type an NSE symbol such as RELIANCE', covers: 'The site covers NSE stocks that trade ₹25 crore+ a day',
    // NSE lets you hold a short overnight only through futures and options, so a name without them is never a short setup here
    shortOk: s => !!s.fo,
    themes: THEMES_IN,
    // a liquid name no list holds joins the layer that fits its industry: [industry, theme, layer]
    auto: [['Aerospace & defence', 'ai', 'Defence & shipbuilding'], ['Railways', 'ai', 'Railways'], ['Electrical equipment & cables', 'ai', 'Power equipment & grid'], ['Power producers & grid', 'ai', 'Power producers & renewables'],
      ['Solar equipment', 'ai', 'Solar makers'], ['Construction & engineering', 'ai', 'Construction, ports & airports'], ['Industrial machinery', 'ai', 'Industrial machinery'], ['Electronics manufacturing', 'ai', 'Electronics manufacturing'],
      ['State-owned (PSU) banks', 'tech', 'State-owned (PSU) banks'], ['Private banks', 'tech', 'Private banks'], ['Lenders (NBFCs)', 'tech', 'Consumer & business lenders'], ['Housing finance', 'tech', 'Housing finance'],
      ['Capital markets & asset managers', 'tech', 'Exchanges, brokers & asset managers'], ['Insurance', 'tech', 'Insurance'],
      ['IT services', 'food', 'Mid-cap IT & engineering'], ['Software & fintech', 'food', 'Software & fintech'], ['Internet platforms', 'food', 'Internet platforms'], ['Telecom & networks', 'food', 'Telecom & networks'], ['Media & entertainment', 'food', 'Media & entertainment']],
    secD: {'Health Care': 'Drug makers, hospitals, diagnostics and devices', Industrials: 'Logistics, metal products, conglomerates and business services', Financials: 'Banks, lenders, insurers and brokers',
      'Consumer Discretionary': 'Cars and parts, retail, jewellery, hotels, textiles and durables', 'Consumer Staples': 'Food, drinks, tobacco and household goods', Energy: 'Oil, gas and coal', Materials: 'Steel, metals, mining, chemicals, cement and fertilisers',
      'Real Estate': 'Property developers', Utilities: 'City gas and water', 'Information Technology': 'Other technology', 'Communication Services': 'Other telecom and media', Other: 'No sector in the data'},
    // wording in index.html that only fits the US: [text there, text for India], longest phrases first
    html: [
      ['Daily US stock market breadth in plain English', 'Daily Indian stock market (NSE) breadth in plain English'],
      [': Fed, inflation, jobs and earnings dates that can move prices.', ': RBI, budget, inflation, expiry and results dates that can move prices.'],
      ['CPI, the jobs report and Fed (FOMC) days often bring big index swings.', 'RBI decisions, the Union Budget, CPI and monthly expiry days often bring big index swings.'],
      ['AI and Technology (by layer)', 'Capex & defence and Banks & financials (by layer)'], ['Liquid mega caps, then AI, then Technology, then Other', 'Liquid mega caps, then Capex & defence, then Banks & financials, then Other'],
      ['priced at $5 or more that trades $20M+ a day and has an average daily range (ADR) of 5% or more', 'priced at ₹20 or more that trades ₹25 crore+ a day and has an average daily range (ADR) of 4% or more'],
      ['(members from State Street SPY, Wikipedia and iShares IWM holdings)', '(members from NSE Indices)'], [' The Russell 2000 view includes its small caps below $1B, which the rest of the site leaves out.', ' The Smallcap 250 view includes thinly traded names, which the rest of the site leaves out.'],
      ['compare the S&P 500 with the equal-weight version (RSP), which counts every stock the same. If RSP lags by a lot', "compare the Nifty 50 with the equal-weight version, which counts every stock the same (built here from today's members). If it lags by a lot"],
      ['Under 15 is calm, 15 to 25 normal, over 25 stressed, over 30 panic.', 'India VIX usually runs lower than the US one: under 13 is calm, 13 to 18 normal, over 18 stressed, over 24 panic.'],
      ['Tested on 500 liquid stocks, Jan 2024', 'Tested on 500 liquid US stocks (not yet on NSE stocks), Jan 2024'], ['Shorts, same test:', 'Shorts, same US test:'],
      ['McClellan oscillators for NYSE-listed (NYMO) and Nasdaq-listed (NAMO) stocks', 'McClellan oscillators for large and mid caps (LMMO, the Nifty LargeMidcap 250) and smaller caps (SCMO, every other liquid stock). The split is by company size'],
      ['NYMO uses NYSE-listed stocks, NAMO Nasdaq-listed.', 'LMMO uses the Nifty LargeMidcap 250 members, SCMO every other liquid NSE stock.'],
      ["Ours is computed from the site's universe (US stocks over $1B trading $20M+ a day), so readings run close to, but not exactly on, the official $NYMO / $NAMO.", "Both are computed from the site's universe (NSE stocks trading ₹25 crore+ a day). They are this site's own readings, not an official NSE figure."],
      ['when NAMO is much weaker than NYMO, growth and tech are lagging the broad market; when NAMO leads, risk appetite is strong.', 'when SCMO is much weaker than LMMO, money is leaving small caps first, often an early warning; when SCMO leads, risk appetite is strong.'],
      ['Every US stock above $1B that trades at least $20M a day.', 'Every NSE stock that trades at least ₹25 crore a day.'],
      ['A hand-picked basket of AI stocks split into layers, from chips to software: what to buy, what to watch and what to avoid.', "A hand-picked basket of stocks that gain from India's spending on defence, railways, power and factories, split into layers: what to buy, what to watch and what to avoid."],
      ['a hand-picked list, not a data screen. In AI, money usually moves through the layers in waves: chips first, then networking and power, then the software that uses AI. In Agriculture & food, crop inputs and grain traders move first on supply shocks; food makers feel it later through costs.', 'a hand-picked list, plus any new liquid name from the same industries. Order wins, the Union Budget and government spending drive capex and defence names; US tech spending and the rupee drive IT; RBI decisions and credit growth drive banks and lenders.'],
      ['a hand-picked list, not a data screen. Chips, hardware, software, security, cloud and quantum are the technology half; internet, media and telecom are the communication services half. Many names are also on the AI page: this page shows the whole sector, the AI page only the AI trade.', 'a hand-picked list, plus any new liquid name from the same industries. Financials are the largest part of the Nifty 50, so the index rarely trends up without them. State-owned banks, private banks and NBFCs often take turns leading.'],
      ['A hand-picked basket from fertilizer and farm machinery to food makers and distributors: what to buy, what to watch and what to avoid.', 'A hand-picked basket from the IT services giants to software, internet platforms and telecom: what to buy, what to watch and what to avoid.'],
      ['AI, Technology or Agriculture & food lists', 'Capex & defence, Banks & financials or IT & digital lists'],
      ['Start with SPY and QQQ:', 'Start with NIFTYBEES and BANKBEES:'], ['they are the market. An ETF doing better than SPY ("vs SPY" above zero)', 'they are the market. An ETF doing better than NIFTYBEES ("vs Nifty" above zero)'],
      ['the same four labels as the sector table, against SPY:', 'the same four labels as the sector table, against NIFTYBEES:'],
      ['when an industry ETF (for example SMH for chips) leads', 'when an industry ETF (for example MODEFENCE for defence) leads'],
      ['Funds marked "top 10" only publish their 10 biggest holdings for free.', 'Holdings are the members of the index each fund tracks, with weights estimated from market cap. Many Indian ETFs trade thinly: check the spread, and prefer the busiest fund of its kind.'],
      ['Commodity, bond and crypto funds hold no stocks', 'Gold, silver, bond and overseas funds hold no Indian stocks'],
      ['gold, Treasuries (TLT), utilities and staples leading together often means investors are nervous.', 'gold, government bonds, utilities and staples (FMCG) leading together often means investors are nervous.'],
      ['One fund per theme, plus commodities, bonds and bitcoin, each against the S&P 500.', 'One fund per theme, plus gold, silver, bonds and overseas funds, each against the Nifty 50.'],
      ['A rising dollar and rising Treasuries (TLT) together usually mean investors are cautious; rising copper and oil usually mean they expect growth.', 'Rising gold and rising government bonds together usually mean investors are cautious. India imports most of its oil, so a rising Brent price and a weaker rupee usually hurt the market.'],
      ['Commodities, bonds, dollar and bitcoin', 'Gold, silver, bonds and overseas funds'],
      ['index, sector, commodity, crypto, bond and industry funds', 'index, bank, sector, gold and silver, bond and overseas, and theme funds'],
      ['(US stocks above $1B market cap plus recent IPOs, trading $20M+ a day)', '(NSE stocks trading ₹25 crore+ a day, recent IPOs included, trade-for-trade names left out)'],
      ['A Python job downloads daily prices for all US stocks above $1B market cap (plus recent IPOs), keeps those trading at least $20M a day, and writes one JSON file.', "A Python job downloads daily prices for about 1,100 NSE stocks (the Nifty Total Market index plus other busy names), fills the newest session from NSE's own daily report, keeps those trading at least ₹25 crore a day, and writes one JSON file."],
      ['The biggest, most traded US stocks', 'The biggest, most traded NSE stocks'],
      ["The market's expected 30-day volatility of the S&P 500, priced from options.", "The market's expected 30-day volatility of the Nifty 50, priced from options (India VIX)."],
      ["a stock's typical daily move in dollars", "a stock's typical daily move in rupees"],
      ['All liquid US stocks', 'All liquid NSE stocks'], ['Agriculture & food theme', 'IT & digital theme'], ['Agriculture & food', 'IT & digital'], ['AI theme', 'Capex & defence theme'], ['Technology theme', 'Banks & financials theme'],
      ['four boxes per side: Liquid mega caps (by industry), AI', 'four boxes per side: Liquid mega caps (by industry), Capex & defence'],
      ['Equal weight (RSP)', 'Equal weight'],
      ['Use them for short sales or puts.', 'NSE only lets you hold a short overnight through futures and options, so only names that have them can show a short setup; the rest say Avoid.'],
      ['S&P 500, Nasdaq 100 or Russell 2000', 'Nifty 50, Midcap 150 or Smallcap 250'],
      ['$20M+', '₹25 crore+'], ['($)', '(₹)'], ['Breadth Pulse US', 'Breadth Pulse India'], ['S&P 500', 'Nifty 50'], ['Nasdaq 100', 'Nifty Midcap 150'], ['Russell 2000', 'Nifty Smallcap 250'],
      ['NYMO', 'LMMO'], ['NAMO', 'SCMO'], ['NYSI', 'LMSI'], ['NASI', 'SCSI'], ['US stocks', 'NSE stocks'], ['NVDA', 'RELIANCE'],
    ],
    exact: {AI: 'Capex & defence', Technology: 'Banks & financials', US: 'India'},
    finds: {'ai-find': 'LT', 'tech-find': 'HDFCBANK', 'food-find': 'INFY', 'rest-find': 'TITAN'},
    acct: 1000000,                                         // position sizer starting account, ₹10 lakh
    megaCaps: [['200', '₹2 lakh crore'], ['100', '₹1 lakh crore'], ['50', '₹50,000 crore']], megaDvs: [['500', '₹500 crore'], ['250', '₹250 crore'], ['100', '₹100 crore']],
  };

  const M = id === 'in' ? IN : US;
  // a TradingView watchlist file: section headings stay, tickers get their exchange
  M.tvList = txt => txt.split(',').map(x => x.startsWith('###') || !x ? x : M.tv(x)).join(',');
  return M;
})();

/* ---------- the US | INDIA switch, and the page text for India ---------- */
{
  const sw = document.getElementById('mktsw');
  if (sw) {
    sw.querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.m === MKT.id));
      b.onclick = () => { if (b.dataset.m === MKT.id) return;
        try { localStorage.setItem('bp.market', b.dataset.m); } catch { /* private window: the address carries it */ }
        const q = new URLSearchParams(location.search); q.set('m', b.dataset.m); location.search = String(q); };     // the #page stays in the address
    });
  }
  if (MKT.html) {
    const swap = s => { for (const [a, b] of MKT.html) if (s.includes(a)) s = s.split(a).join(b); return s; };
    const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT), nodes = [];
    while (w.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(w.currentNode.parentNode.nodeName) && !w.currentNode.parentNode.closest?.('#mktsw')) nodes.push(w.currentNode);
    for (const n of nodes) { const t = n.nodeValue, k = t.trim(), v = MKT.exact[k] ? t.replace(k, MKT.exact[k]) : swap(t); if (v !== t) n.nodeValue = v; }
    for (const e of document.querySelectorAll('[placeholder],[title],[aria-label],meta[name=description]')) for (const a of ['placeholder', 'title', 'aria-label', 'content']) { const t = e.getAttribute(a); if (t && swap(t) !== t) e.setAttribute(a, swap(t)); }
    for (const [id, t] of Object.entries(MKT.finds)) document.getElementById(id)?.setAttribute('placeholder', t);
    const opts = (id, list) => { const s = document.getElementById(id); if (s) s.innerHTML = list.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); };
    const ac = document.getElementById('sz-acct'); if (ac) { ac.value = MKT.acct; ac.step = 1000; }
    opts('mega-cap', MKT.megaCaps); opts('mega-dv', MKT.megaDvs);
    document.documentElement.dataset.market = MKT.id;
  }
}
