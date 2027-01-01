import React, { useState, useMemo, useEffect, useRef } from "react";
import { ShoppingBasket, Plus, Minus, Trash2, Carrot, Pencil, X, Check, User, ArrowDownAZ, ChevronUp, ChevronDown, Search, History, TrendingUp, TrendingDown, Minus as MinusFlat, Save, ChevronRight, Camera, AlertTriangle, Layers, ArrowUp, List, CreditCard, Upload, Star, Scale } from "lucide-react";

const YONTEM_SECENEKLERI = [
  { yontem: "gunluk_toplam", ad: "Gün İçi Toplama Dayalı", aciklama: "Aynı gündeki alışverişler toplanır, o günün toplamı eşiği kaç kez geçtiyse o kadar kez ödül verir" },
  { yontem: "her_cekim", ad: "Her Çekime Dayalı", aciklama: "Her alışveriş kendi başına ayrı değerlendirilir, eşiği geçen her alışveriş ayrı ödül verir" },
  { yontem: "gunde_ilk", ad: "Günde Bir Kez (İlk Alışverişte)", aciklama: "Sadece günün ilk alışverişi eşiği geçiyorsa, günde tek seferlik sabit ödül verir" },
];

const VARSAYILAN_KURAL_TIPLERI = [
  { id: "gunluk_toplam", ad: "Gün İçinde Toplam", yontem: "gunluk_toplam" },
  { id: "her_cekim", ad: "Her Çekimde", yontem: "her_cekim" },
  { id: "gunde_ilk", ad: "Günde Bir (İlk Alışveriş)", yontem: "gunde_ilk" },
];

/* ================= YARDIMCI FONKSİYONLAR ================= */
// Türkiye saatine göre gün anahtarı (UTC kaymasını önler): "2026-10-18"
const yerelGunAnahtari = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// Kaç tane alanını okur: 0 geçerli bir değerdir ("almadım"), boş/geçersizse 1 kabul edilir.
const kacTaneOku = (deger) => {
  const n = parseInt(String(deger ?? "").trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : 1;
};
// Ürün hangi giriş şekliyle kaydedildiyse düzenlemede de o şekilde açılır. Eski kayıtlarda bilgi yoksa "toplam".
const doldurmaModu = (u) => (u && (u.girisModu === "birimFiyati" || u.girisModu === "toplam")) ? u.girisModu : "toplam";
// Forma yazılacak sayı metni (kayan nokta kırıntılarını temizler, virgülle yazar).
const sayiMetni = (n, ondalik = 4) => {
  const x = Number(n);
  if (!Number.isFinite(x)) return "";
  return String(parseFloat(x.toFixed(ondalik))).replace(".", ",");
};
// Kayıtlı ürünü forma dökerken fiyat kutularına ne yazılacağını, kaydedildiği giriş şekline göre hesaplar.
/* ---- Ölçü birimleri ----
   gram  : miktar gram, fiyatı kg başına (1000'e bölünür)
   litre : miktar litre (ondalıklı, ör. 25,55), fiyatı litre başına
   adet  : miktar paketteki/kolideki adet, fiyatı adet başına */
function olcuMu(b) { return b === "gram" || b === "litre"; }
function birimBoleni(b) { return b === "gram" ? 1000 : 1; }
function buyukBirim(b) { return b === "gram" ? "kg" : b === "litre" ? "L" : "adet"; }
function litreFmt(n) { return (Number(n) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 2 }); }
function tamSayiFmt(n) { return (Number(n) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 }); }
function miktarYaz(m, b) { return b === "gram" ? `${tamSayiFmt(m)} g` : b === "litre" ? `${litreFmt(m)} L` : `${tamSayiFmt(m)} adet`; }
// Akaryakıt kayıtları eskiden "gram" ile girilirdi (1000 g = 1 L); litreye çevrilir
const YAKIT_ADI = /benzin|motorin|mazot|dizel|diesel|lpg|otogaz|akaryak/i;
function yakitKaydiMi(u, kategori) { return kategori === "Akaryakıt" || YAKIT_ADI.test((u && u.ad) || ""); }
function litreyeCevir(u) { return { ...u, birim: "litre", miktar: Math.round(((Number(u.miktar) || 0) / 1000) * 1000) / 1000 }; }
function kmOku(metin) { const n = parseFloat(String(metin || "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".")); return n > 0 ? Math.round(n) : 0; }

const kayittanFiyatAlanlari = (u, kacTane) => {
  const girisModu = doldurmaModu(u);
  const fiyat = Number(u.fiyat) || 0;
  const k = Number.isFinite(Number(kacTane)) ? Number(kacTane) : (Number(u.kacTane) || 1);
  if (u.birim === "adet" && girisModu === "toplam") {
    return { girisModu, fiyatMetni: sayiMetni(fiyat * Math.max(k, 1), 2), kgFiyatMetni: "" };
  }
  if (olcuMu(u.birim) && girisModu === "birimFiyati") {
    const kg = Number(u.birimFiyati) || (Number(u.miktar) > 0 ? (fiyat / Number(u.miktar)) * birimBoleni(u.birim) : 0);
    return { girisModu, fiyatMetni: sayiMetni(fiyat), kgFiyatMetni: sayiMetni(kg, 2) };
  }
  return { girisModu, fiyatMetni: sayiMetni(fiyat), kgFiyatMetni: "" };
};
const tarihAdi = (d) => d.toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });
// "2026-10-11" biçimindeki takvim değerini yerel saatle Date'e çevirir.
const takvimdenTarih = (deger) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deger || "");
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d) ? null : d;
};
// Kaydet panelindeki tarih + market adından alışveriş adını oluşturur: "11 Ekim 2026 · A101"
const kayitIsmiOlustur = (tarihDegeri, market) => {
  const d = takvimdenTarih(tarihDegeri) || new Date();
  const m = (market || "").trim();
  return m ? `${tarihAdi(d)} · ${m}` : tarihAdi(d);
};

// Arama: yazılan kelimelerin hepsi addaki herhangi bir yerde geçiyorsa eşleşir; kelime sırası önemli değil.
// ("su kayın" → "Kayın Su 2x5L" bulunur.) Büyük/küçük harf ve Türkçe karakterler dikkate alınmaz ("kayin" de "Kayın"ı bulur).
function aramaMetni(s) {
  return String(s || "").toLocaleLowerCase("tr").replace(/[âä]/g, "a").replace(/[îıï]/g, "i").replace(/[ûü]/g, "u").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ç/g, "c").replace(/ö/g, "o").replace(/\s+/g, " ").trim();
}
function aramaEslesir(metin, sorgu) {
  const m = aramaMetni(metin);
  const kelimeler = aramaMetni(sorgu).split(" ").filter(Boolean);
  return kelimeler.length > 0 && kelimeler.every((k) => m.includes(k));
}
// Sıralama puanı: ad sorguyla başlıyorsa önce, kelime başlarıyla eşleşiyorsa sonra, kalanlar en sonda.
function aramaPuani(metin, sorgu) {
  const m = aramaMetni(metin), q = aramaMetni(sorgu);
  if (m.startsWith(q)) return 0;
  const kelimeBaslari = q.split(" ").every((k) => m.split(/[\s\-\/(),.]+/).some((w) => w.startsWith(k)));
  return kelimeBaslari ? 1 : 2;
}

/* ================= ORTAK YARDIMCILAR (geçmiş özeti, grafik, market karşılaştırma) =================
   Bu parçalar HTML metni üretir ve ekranda dangerouslySetInnerHTML ile gösterilir; içlerindeki
   düğmeler data-action ile, sarmalayan öğenin onClick'i üzerinden çalışır. */
const htmlKacis = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tlFmt = (n) => (Number(n) || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TR_AY_KISA = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const TR_AY_UZUN = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const ayAnahtari = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const ayAdi = (key, kisa) => { const [y, m] = key.split("-").map(Number); return kisa ? TR_AY_KISA[m - 1] : `${TR_AY_UZUN[m - 1]} ${y}`; };
const ayKaydir = (key, n) => { const [y, m] = key.split("-").map(Number); return ayAnahtari(new Date(y, m - 1 + n, 1)); };
const tarihKisa = (t) => new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "2-digit" });
// Eski kayıtlarda ürünün market adı yoksa alışverişin adından çıkar: "25 Eylül 2026 Bim" → "Bim"
const arsivMarketi = (a) => {
  const m = /^\s*\d{1,2}\s+\S+\s+\d{4}\s*[·\-–]?\s*(.*)$/.exec((a && a.isim) || "");
  return m && m[1].trim() ? m[1].trim() : "";
};
const urunMarketi = (u, a) => (u.marketAdi || "").trim() || arsivMarketi(a);

/* ================= BORÇ / ALACAK DEFTERİ ================= */
// "Başkası için" alınan ürünler kişi kişi toplanır. Ödenenler: { "arsivId:urunId": "tarih" }
function borcVerisi(arsiv, odenenler) {
  const kisiler = new Map();
  arsiv.forEach((a) => (a.urunler || []).forEach((u) => {
    const n = Number(u.baskasiAdet) || 0;
    if (!(n > 0)) return;
    const ad = (u.kimIcin || "").trim() || "İsim belirtilmedi";
    const key = ad.toLocaleLowerCase("tr");
    let k = kisiler.get(key);
    if (!k) { k = { key, ad, kalemler: [], acik: 0, odenen: 0, acikSayi: 0, sonT: 0 }; kisiler.set(key, k); }
    const anahtar = `${a.id}:${u.id}`;
    const tutar = (Number(u.fiyat) || 0) * n;
    const odendi = !!(odenenler && odenenler[anahtar]);
    k.kalemler.push({ anahtar, tarih: a.tarih, market: urunMarketi(u, a), ad: u.ad, n, kacTane: u.kacTane, tutar, odendi, odenmeTarihi: odendi ? odenenler[anahtar] : null });
    if (odendi) k.odenen += tutar; else { k.acik += tutar; k.acikSayi += 1; }
    k.sonT = Math.max(k.sonT, new Date(a.tarih).getTime());
  }));
  const liste = [...kisiler.values()];
  liste.forEach((k) => k.kalemler.sort((x, y) => new Date(y.tarih) - new Date(x.tarih)));
  liste.sort((a, b) => b.acik - a.acik || b.sonT - a.sonT);
  return liste;
}
function borcMetni(k) {
  const satirlar = k.kalemler.filter((x) => !x.odendi).map((x) => `• ${tarihKisa(x.tarih)} · ${x.ad}${x.kacTane > 1 ? ` (${x.n}/${x.kacTane})` : ""} — ${tlFmt(x.tutar)}₺`);
  return `${k.ad} için aldıklarım:\n${satirlar.join("\n")}\nToplam: ${tlFmt(k.acik)}₺`;
}
function borclarHTML({ veri, acikKey, odenenleriGoster }) {
  const toplamAcik = veri.reduce((t, k) => t + k.acik, 0);
  const toplamOdenen = veri.reduce((t, k) => t + k.odenen, 0);
  const acikKisi = veri.filter((k) => k.acik > 0.004);
  const acikKalem = veri.reduce((t, k) => t + k.acikSayi, 0);
  if (!veri.length) return `<div class="borc-bos"><b>👤 Henüz başkası için alınmış ürün yok</b>Ürün eklerken "Başkası için" satırından kaç tanesinin kimin için olduğunu seçersen, burada kişi kişi ne kadar alacağın olduğu görünür.</div>`;
  let html = `
    <div class="borc-ozet">
      <div class="borc-ozet-ust"><span>Toplam alacağın</span><button class="borc-goster ${odenenleriGoster ? "active" : ""}" data-action="borc-odenen-goster">${odenenleriGoster ? "✓ " : ""}Ödenenleri göster</button></div>
      <div class="borc-ozet-tutar">${tlFmt(toplamAcik)}₺</div>
      <div class="borc-ozet-alt">${acikKisi.length} kişi · ${acikKalem} ürün ödenmedi${toplamOdenen > 0 ? ` · ödenen ${tlFmt(toplamOdenen)}₺` : ""}</div>
    </div>`;
  const gosterilen = odenenleriGoster ? veri : acikKisi;
  if (!gosterilen.length) html += `<div class="borc-bos"><b>🎉 Ödenmemiş alacağın yok</b>Herkes borcunu ödemiş. Geçmiş kayıtları görmek için "Ödenenleri göster"e dokun.</div>`;
  gosterilen.forEach((k) => {
    const acik = acikKey === k.key;
    const kalemler = odenenleriGoster ? k.kalemler : k.kalemler.filter((x) => !x.odendi);
    html += `
    <div class="borc-kart ${k.acik > 0.004 ? "" : "kapandi"}">
      <div class="borc-ust" data-action="borc-ac" data-key="${htmlKacis(k.key)}" role="button" tabindex="0" aria-expanded="${acik}">
        <div class="borc-avatar">${htmlKacis(k.ad.trim().charAt(0).toLocaleUpperCase("tr") || "?")}</div>
        <div class="borc-sol">
          <div class="borc-ad">${htmlKacis(k.ad)}</div>
          <div class="borc-alt">${k.acikSayi ? `${k.acikSayi} ürün ödenmedi` : "hepsi ödendi"} · son: ${tarihKisa(k.sonT)}</div>
        </div>
        <div class="borc-tutar">${tlFmt(k.acik)}₺<span class="borc-ok">${acik ? "▾" : "›"}</span></div>
      </div>
      ${k.acik > 0.004 ? `<div class="borc-butonlar">
        <button class="borc-gonder" data-action="borc-gonder" data-key="${htmlKacis(k.key)}">📤 Özeti gönder</button>
        <button class="borc-tumu" data-action="borc-tumu" data-key="${htmlKacis(k.key)}">✓ Tümü ödendi</button>
      </div>` : ""}
      ${acik ? `<div class="borc-kalemler">
        ${kalemler.map((x) => `
          <label class="borc-kalem ${x.odendi ? "odendi" : ""}">
            <input type="checkbox" data-action="borc-odendi" data-anahtar="${htmlKacis(x.anahtar)}" ${x.odendi ? "checked" : ""} />
            <span class="borc-kalem-metin"><b>${htmlKacis(x.ad)}${x.kacTane > 1 ? ` <small>(${x.n}/${x.kacTane})</small>` : ""}</b><small>${tarihKisa(x.tarih)}${x.market ? ` · ${htmlKacis(x.market)}` : ""}${x.odendi ? ` · ödendi ${tarihKisa(x.odenmeTarihi)}` : ""}</small></span>
            <span class="borc-kalem-tutar">${tlFmt(x.tutar)}₺</span>
          </label>`).join("") || `<div class="borc-bos-kucuk">Gösterilecek kayıt yok</div>`}
        <div class="borc-ipucu">Ödenenleri işaretle; işaretini kaldırırsan tekrar borç olarak görünür.</div>
      </div>` : ""}
    </div>`;
  });
  return html;
}

/* ================= YAKIT TAKİBİ ================= */
// Litre ile kaydedilmiş dolumlar; km girilmişse tüketim (tam depo yöntemi): bu dolumun litresi / önceki dolumdan beri gidilen km
function yakitVerisi(arsiv) {
  const dolumlar = [], fiyatlar = [];
  arsiv.forEach((a) => (a.urunler || []).forEach((u) => {
    if (u.birim !== "litre" || !(u.birimFiyati > 0)) return;
    const kayit = { anahtar: `${a.id}:${u.id}`, arsivId: a.id, urunId: u.id, tarih: a.tarih, istasyon: urunMarketi(u, a), tur: (u.ad || "Yakıt").trim(), litre: (Number(u.miktar) || 0) * (Number(u.kacTane) || 0), tutar: Number(u.satirToplami) || 0, lFiyat: u.birimFiyati, km: Number(u.km) || 0 };
    fiyatlar.push(kayit);
    // 2 litreden az alımlar (ör. 1 L = sadece fiyatı not etmek) dolum sayılmaz, fiyat geçmişinde kalır
    if ((Number(u.kacTane) || 0) > 0 && kayit.litre > 2) dolumlar.push(kayit);
  }));
  dolumlar.sort((x, y) => new Date(x.tarih) - new Date(y.tarih) || x.km - y.km);
  fiyatlar.sort((x, y) => new Date(x.tarih) - new Date(y.tarih));
  // Tüketim: yakıt türüne göre (farklı araçlar olabilir), km sırasına göre
  const turler = {};
  dolumlar.forEach((d) => { const t = d.tur.toLocaleLowerCase("tr"); (turler[t] = turler[t] || { ad: d.tur, dolumlar: [] }).dolumlar.push(d); });
  Object.values(turler).forEach((t) => {
    const kmli = t.dolumlar.filter((d) => d.km > 0).sort((x, y) => x.km - y.km);
    let topL = 0, topKm = 0, topTl = 0;
    for (let i = 1; i < kmli.length; i++) {
      const mesafe = kmli[i].km - kmli[i - 1].km;
      if (mesafe > 0 && mesafe < 5000) {
        kmli[i].l100 = (kmli[i].litre / mesafe) * 100; kmli[i].tlKm = kmli[i].tutar / mesafe; kmli[i].mesafe = mesafe;
        topL += kmli[i].litre; topKm += mesafe; topTl += kmli[i].tutar;
      }
    }
    t.l100 = topKm > 0 ? (topL / topKm) * 100 : null;
    t.tlKm = topKm > 0 ? topTl / topKm : null;
    t.km = topKm;
    const tf = fiyatlar.filter((f) => f.tur.toLocaleLowerCase("tr") === t.ad.toLocaleLowerCase("tr"));
    t.sonFiyat = tf.length ? tf[tf.length - 1] : null;
    t.oncekiFiyat = tf.length > 1 ? tf[tf.length - 2] : null;
  });
  return { dolumlar, turler: Object.values(turler) };
}
function yakitHTML({ veri }) {
  const { dolumlar, turler } = veri;
  if (!dolumlar.length) return `<div class="borc-bos"><b>⛽ Henüz litre ile kaydedilmiş yakıt alımı yok</b>Ürün eklerken "Litre ile"yi seçip aldığın litreyi ve ödediğin tutarı yaz. Göstergedeki kilometreyi de yazarsan 100 km'de kaç litre yaktığını ve km başına maliyeti hesaplarım.</div>`;
  const simdi = new Date();
  const buAy = dolumlar.filter((d) => { const t = new Date(d.tarih); return t.getFullYear() === simdi.getFullYear() && t.getMonth() === simdi.getMonth(); });
  const buYil = dolumlar.filter((d) => new Date(d.tarih).getFullYear() === simdi.getFullYear());
  const son12 = dolumlar.filter((d) => simdi - new Date(d.tarih) < 365 * 864e5);
  const topla = (l, f) => l.reduce((t, x) => t + f(x), 0);
  const ortFiyat = topla(son12, (x) => x.litre) > 0 ? topla(son12, (x) => x.tutar) / topla(son12, (x) => x.litre) : 0;
  let html = `
    <div class="yakit-ozet">
      <div><span>Bu ay</span><b>${tlFmt(topla(buAy, (x) => x.tutar))}₺</b><small>${litreFmt(topla(buAy, (x) => x.litre))} L</small></div>
      <div><span>${simdi.getFullYear()}</span><b>${tlFmt(topla(buYil, (x) => x.tutar))}₺</b><small>${litreFmt(topla(buYil, (x) => x.litre))} L</small></div>
      <div><span>Ort. litre fiyatı</span><b>${tlFmt(ortFiyat)}₺</b><small>son 12 ay</small></div>
    </div>`;
  turler.forEach((t) => {
    const sf = t.sonFiyat, of = t.oncekiFiyat;
    const d = sf && of && of.lFiyat > 0 ? ((sf.lFiyat - of.lFiyat) / of.lFiyat) * 100 : null;
    html += `
    <div class="yakit-tur">
      <div class="yakit-tur-ust">
        <b>⛽ ${htmlKacis(t.ad)}</b>
        ${sf ? `<span class="yakit-fiyat">${tlFmt(sf.lFiyat)}₺/L${d !== null && Math.abs(d) >= 0.05 ? ` <em class="${d > 0 ? "artti" : "azaldi"}">${d > 0 ? "▲" : "▼"}${tlFmt(Math.abs(d))}%</em>` : ""}</span>` : ""}
      </div>
      ${t.l100 !== null ? `<div class="yakit-tuketim">
        <div><span>Ortalama tüketim</span><b>${litreFmt(t.l100)} L</b><small>/100 km</small></div>
        <div><span>Km başına</span><b>${tlFmt(t.tlKm)}₺</b><small>/km</small></div>
        <div><span>Takip edilen yol</span><b>${tamSayiFmt(t.km)}</b><small>km</small></div>
      </div>` : `<div class="yakit-ipucu">Tüketimi hesaplamak için aşağıdaki dolumlara göstergedeki kilometreyi yaz (en az 2 dolum, her seferinde depoyu doldurduysan en doğru sonucu verir).</div>`}
    </div>`;
  });
  html += `<p class="yakit-baslik">Dolumlar <span>${dolumlar.length}</span></p><div class="yakit-liste">`;
  [...dolumlar].reverse().forEach((d) => {
    html += `
      <div class="yakit-satir">
        <div class="yakit-sol">
          <b>${new Date(d.tarih).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })} · ${htmlKacis(d.tur)}</b>
          <small>${d.istasyon ? htmlKacis(d.istasyon) + " · " : ""}${litreFmt(d.litre)} L × ${tlFmt(d.lFiyat)}₺ = <strong>${tlFmt(d.tutar)}₺</strong></small>
          ${d.l100 ? `<small class="yakit-hesap">${tamSayiFmt(d.mesafe)} km'de ${litreFmt(d.l100)} L/100 km · ${tlFmt(d.tlKm)}₺/km</small>` : ""}
        </div>
        <label class="yakit-km"><span>km</span><input type="text" inputmode="numeric" data-yakit-km="${htmlKacis(d.anahtar)}" value="${d.km ? tamSayiFmt(d.km) : ""}" placeholder="—" /></label>
      </div>`;
  });
  return html + `</div>`;
}

/* ================= RAF BAŞI HESAPLAYICI ================= */
const HESAP_BIRIMLERI = { g: ["kg", 0.001], kg: ["kg", 1], ml: ["L", 0.001], L: ["L", 1], adet: ["adet", 1] };
function hesapSonuclari(secenekler) {
  const s = secenekler.map((x, i) => {
    const fiyat = parseFloat(String(x.fiyat || "").replace(/\s/g, "").replace(",", "."));
    const miktar = parseFloat(String(x.miktar || "").replace(/\s/g, "").replace(",", "."));
    const [grup, carpan] = HESAP_BIRIMLERI[x.birim] || HESAP_BIRIMLERI.g;
    const ok = fiyat > 0 && miktar > 0;
    return { i, harf: "ABCD"[i], ok, grup, birimFiyat: ok ? fiyat / (miktar * carpan) : null, fiyat, miktar };
  });
  const gecerli = s.filter((x) => x.ok);
  const gruplar = [...new Set(gecerli.map((x) => x.grup))];
  const karisik = gruplar.length > 1;
  const enUcuz = !karisik && gecerli.length >= 2 ? gecerli.reduce((a, b) => (b.birimFiyat < a.birimFiyat ? b : a)) : null;
  return { s, gecerli, karisik, enUcuz, grup: gruplar[0] || null };
}
function hesapSonucHTML({ sonuc, gecmis }) {
  const { s, gecerli, karisik, enUcuz, grup } = sonuc;
  const kartlar = s.map((x) => {
    if (!x.ok) return `<div class="hesap-sonuc bos" data-hesap-sonuc="${x.i}">—</div>`;
    let ek = "";
    if (enUcuz && x !== enUcuz) {
      const fark = ((x.birimFiyat - enUcuz.birimFiyat) / enUcuz.birimFiyat) * 100;
      ek = Math.abs(fark) < 0.05 ? `<em class="esit">aynı fiyat</em>` : `<em class="pahali">%${tlFmt(fark)} daha pahalı</em>`;
    } else if (enUcuz && x === enUcuz) ek = `<em class="ucuz">✓ En ucuz</em>`;
    return `<div class="hesap-sonuc ${enUcuz === x ? "kazanan" : ""}" data-hesap-sonuc="${x.i}"><b>${tlFmt(x.birimFiyat)}₺</b><small>/${x.grup}</small>${ek}</div>`;
  });
  let ozet = "";
  if (karisik) ozet = `<div class="hesap-uyari">⚠️ Farklı ölçüler karşılaştırılamaz (${[...new Set(gecerli.map((x) => x.grup))].join(" / ")}). Hepsini aynı türde (ağırlık, hacim ya da adet) gir.</div>`;
  else if (enUcuz) {
    const ikinci = gecerli.filter((x) => x !== enUcuz).reduce((a, b) => (b.birimFiyat < a.birimFiyat ? b : a));
    const tasarruf = ikinci.birimFiyat - enUcuz.birimFiyat;
    ozet = tasarruf < 0.005
      ? `<div class="hesap-ozet">İkisi de aynı: <b>${tlFmt(enUcuz.birimFiyat)}₺/${grup}</b></div>`
      : `<div class="hesap-ozet">🏆 <b>${enUcuz.harf}</b> daha ucuz: ${grup} başına <b>${tlFmt(tasarruf)}₺</b> tasarruf (%${tlFmt((tasarruf / ikinci.birimFiyat) * 100)})</div>`;
  } else ozet = `<div class="hesap-ozet soluk">Karşılaştırmak için en az iki seçeneğin fiyatını ve miktarını yaz.</div>`;
  if (gecmis && gecmis.enUcuz) {
    const g = gecmis.enUcuz, gb = buyukBirim(g.birim);
    const karsi = gecerli.length ? (enUcuz || gecerli.reduce((a, b) => (b.birimFiyat < a.birimFiyat ? b : a))) : null;
    const uyumlu = karsi && (karsi.grup === gb || (gb === "kg" && karsi.grup === "L") || (gb === "L" && karsi.grup === "kg"));
    let yorum = "";
    if (uyumlu) {
      const f = ((karsi.birimFiyat - g.birimFiyati) / g.birimFiyati) * 100;
      yorum = f <= 0.05 ? ` — <b class="ucuz">şu anki en iyi seçenek geçmişteki en ucuzdan bile ucuz 🎉</b>` : ` — şu anki en iyi seçenek bundan <b class="pahali">%${tlFmt(f)} pahalı</b>`;
    }
    ozet += `<div class="hesap-gecmis">📜 <b>${htmlKacis(gecmis.ad)}</b> en ucuz <b>${tlFmt(g.birimFiyati)}₺/${gb}</b>${g.marketAdi ? ` (${htmlKacis(g.marketAdi)}, ${tarihKisa(g.tarih)})` : ` (${tarihKisa(g.tarih)})`}${gecmis.son && gecmis.son !== g ? `, son ${tlFmt(gecmis.son.birimFiyati)}₺/${gb}` : ""}${yorum}</div>`;
  }
  return { kartlar, ozet };
}

/* ================= YEDEKLERİ BİRLEŞTİR ================= */
// Dosyadaki verileri mevcutlara ekler. Aynı kimlikli kayıt iki yerde farklıysa dosyadaki hali alınır.
function yedekleriBirlestir(mevcut, gelen) {
  const say = { yeniAlisveris: 0, guncellenen: 0, yeniAd: 0, yeniListe: 0 };
  const esit = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const arsivMap = new Map(mevcut.arsiv.map((a) => [a.id, a]));
  gelen.arsiv.forEach((g) => {
    const m = arsivMap.get(g.id);
    if (!m) { arsivMap.set(g.id, g); say.yeniAlisveris++; return; }
    if (esit(m, g)) return;
    const um = new Map(m.urunler.map((u) => [u.id, u]));
    g.urunler.forEach((u) => um.set(u.id, um.has(u.id) ? { ...um.get(u.id), ...u } : u)); // dosyada olmayan alanlar (ör. km) korunur
    const yeni = { ...m, ...g, urunler: [...um.values()] };
    if (!esit(yeni, m)) { arsivMap.set(g.id, yeni); say.guncellenen++; }
  });
  const arsiv = [...arsivMap.values()].sort((a, b) => new Date(b.tarih) - new Date(a.tarih) || b.id - a.id);
  const lm = new Map(mevcut.urunler.map((u) => [u.id, u]));
  gelen.urunler.forEach((u) => { if (!lm.has(u.id)) say.yeniListe++; lm.set(u.id, u); });
  const gor = new Set(mevcut.urunGecmisi.map((n) => n.trim().toLocaleLowerCase("tr")));
  const urunGecmisi = [...mevcut.urunGecmisi];
  gelen.urunGecmisi.forEach((n) => { const k = n.trim().toLocaleLowerCase("tr"); if (!gor.has(k)) { gor.add(k); urunGecmisi.push(n); say.yeniAd++; } });
  const idBirlestir = (a, b) => { const m = new Map(a.map((x) => [x.id, x])); b.forEach((x) => m.set(x.id, x)); return [...m.values()]; };
  const favMap = new Map(mevcut.favoriler.map((f) => [f.ad.trim().toLocaleLowerCase("tr"), f]));
  gelen.favoriler.forEach((f) => { const k = f.ad.trim().toLocaleLowerCase("tr"); const m = favMap.get(k); favMap.set(k, m ? { ...m, hedef: f.hedef || m.hedef } : f); });
  const marketGor = new Set(mevcut.marketAdlari.map((m) => m.toLocaleLowerCase("tr")));
  const marketAdlari = [...mevcut.marketAdlari, ...gelen.marketAdlari.filter((m) => !marketGor.has(m.toLocaleLowerCase("tr")) && marketGor.add(m.toLocaleLowerCase("tr")))];
  return {
    arsiv, urunler: [...lm.values()], urunGecmisi,
    kartKampanyalari: idBirlestir(mevcut.kartKampanyalari, gelen.kartKampanyalari),
    kuralTipleri: idBirlestir(mevcut.kuralTipleri, gelen.kuralTipleri),
    favoriler: [...favMap.values()], marketAdlari,
    odenenler: { ...mevcut.odenenler, ...gelen.odenenler },
    say,
  };
}
function birlestirmeMesaji(say) {
  const p = [];
  if (say.yeniAlisveris) p.push(`${say.yeniAlisveris} yeni alışveriş`);
  if (say.guncellenen) p.push(`${say.guncellenen} alışveriş güncellendi`);
  if (say.yeniListe) p.push(`listeye ${say.yeniListe} ürün`);
  if (say.yeniAd) p.push(`${say.yeniAd} yeni ürün adı`);
  return p.length ? `✓ Birleştirildi: ${p.join(", ")}.` : "✓ Birleştirildi: bu cihazda olmayan yeni bir kayıt bulunmadı.";
}

/* ---- Adlar › elle ad eklerken mevcut adlardan öneri ---- */
function adEkleOnerileri(liste, q) {
  q = String(q || "").trim();
  if (!q) return [];
  return liste.filter((v) => aramaEslesir(v.ad, q)).sort((a, b) => aramaPuani(a.ad, q) - aramaPuani(b.ad, q) || (b.adet || 0) - (a.adet || 0) || a.ad.localeCompare(b.ad, "tr")).slice(0, 8);
}
function adEkleOneriGuncelle(inp, liste, market, vurgu) {
  const kutu = inp && inp.closest(".ad-ekle");
  const el = kutu && kutu.querySelector(".ad-ekle-oneri");
  if (!el) return;
  const q = inp.value.trim();
  const oneriler = adEkleOnerileri(liste, q);
  const v = Math.max(-1, Math.min(vurgu === undefined ? -1 : vurgu, oneriler.length - 1));
  el.dataset.vurgu = String(v);
  el.dataset.adlar = JSON.stringify(oneriler.map((o) => o.ad));
  if (!oneriler.length) { el.innerHTML = ""; el.classList.remove("acik"); inp.setAttribute("aria-expanded", "false"); return; }
  const k = q.toLocaleLowerCase("tr");
  const ayni = oneriler.find((o) => o.key === k);
  el.innerHTML = `
    <div class="ad-ekle-oneri-baslik">${ayni ? `✓ “${htmlKacis(ayni.ad)}” zaten var` : `Benzer mevcut ${market ? "market" : "ürün"} adları`}</div>
    ${oneriler.map((o, i) => `<button type="button" role="option" class="${i === v ? "vurgu" : ""}" aria-selected="${i === v}" data-action="ad-ekle-oneri" data-ad="${htmlKacis(o.ad)}">
      <span>${htmlKacis(o.ad)}</span><small>${o.adet ? `${o.adet} ${market ? "alışveriş" : "kayıt"}` : o.listede ? "listede" : "elle eklendi"}</small>
    </button>`).join("")}
    <div class="ad-ekle-oneri-not">Birine dokunursan kutuya yazılır, istersen değiştirip ekleyebilirsin.</div>`;
  el.classList.add("acik");
  inp.setAttribute("aria-expanded", "true");
  const sec = el.querySelector("button.vurgu");
  if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: "nearest" });
}
function adEkleOneriKapat(kok) {
  (kok || document).querySelectorAll(".ad-ekle-oneri").forEach((el) => { el.innerHTML = ""; el.classList.remove("acik"); el.dataset.vurgu = "-1"; el.dataset.adlar = "[]"; });
}
function adEkleOneriSec(inp, ad) {
  if (!inp) return;
  inp.value = ad;
  adEkleOneriKapat(inp.closest(".ad-ekle"));
  inp.focus();
  try { inp.setSelectionRange(ad.length, ad.length); } catch (e) { /* yok */ }
}
// Klavye: ↓/↑ öneride gezinir, Enter işaretliyi seçer (yoksa ekler), Tab seçer, Esc kapatır. İşlendiyse true döner.
function adEkleTus(e, liste, market) {
  const inp = e.target;
  const el = inp.closest(".ad-ekle") && inp.closest(".ad-ekle").querySelector(".ad-ekle-oneri");
  let adlar = []; try { adlar = JSON.parse((el && el.dataset.adlar) || "[]"); } catch (x) { adlar = []; }
  const v = Number((el && el.dataset.vurgu) || -1);
  const acik = adlar.length > 0;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!acik) { adEkleOneriGuncelle(inp, liste, market, e.key === "ArrowDown" ? 0 : -1); e.preventDefault(); return true; }
    e.preventDefault();
    adEkleOneriGuncelle(inp, liste, market, e.key === "ArrowDown" ? (v + 1) % adlar.length : (v <= 0 ? adlar.length - 1 : v - 1));
    return true;
  }
  if (e.key === "Escape" && acik) { e.preventDefault(); adEkleOneriKapat(inp.closest(".ad-ekle")); return true; }
  if (e.key === "Tab" && !e.shiftKey && acik) { e.preventDefault(); adEkleOneriSec(inp, adlar[v >= 0 ? v : 0]); return true; }
  if (e.key === "Enter" && acik && v >= 0) { e.preventDefault(); adEkleOneriSec(inp, adlar[v]); return true; }
  if (e.key === "Enter") {
    e.preventDefault();
    adEkleOneriKapat(inp.closest(".ad-ekle"));
    const b = inp.closest(".ad-ekle") && inp.closest(".ad-ekle").querySelector('[data-action="ad-ekle"]');
    if (b) b.click();
    return true;
  }
  return false;
}

/* ================= FAVORİLER (HTML metni üreten ortak parçalar) ================= */
// Favori: { ad, hedef, eklenme } — hedef (isteğe bağlı) kg/adet başına hedef fiyat
const FAV_YILDIZ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
const FAV_YILDIZ_DOLU = FAV_YILDIZ.replace('fill="none"', 'fill="currentColor"');
const FAV_SARI = "#E8A317";
function marketAdlariOnar(liste) {
  const gor = new Set(), out = [];
  (Array.isArray(liste) ? liste : []).forEach((m) => { const ad = String(m || "").trim().replace(/\s+/g, " "); const k = ad.toLocaleLowerCase("tr"); if (ad && !gor.has(k)) { gor.add(k); out.push(ad); } });
  return out;
}
const favAnahtar = (ad) => String(ad || "").trim().toLocaleLowerCase("tr");
function favoriOnar(liste) {
  const gor = new Set(), out = [];
  (Array.isArray(liste) ? liste : []).forEach((f) => {
    const ad = String((f && f.ad) || "").trim(); const k = favAnahtar(ad);
    if (!ad || gor.has(k)) return; gor.add(k);
    const h = Number(f.hedef);
    out.push({ ad, hedef: h > 0 ? h : null, eklenme: f.eklenme || new Date().toISOString() });
  });
  return out;
}
function favGecmisiHesapla(ad, arsiv) {
  const k = favAnahtar(ad), out = [];
  arsiv.forEach((a) => (a.urunler || []).forEach((u) => {
    if (favAnahtar(u.ad) !== k || !(u.birimFiyati > 0)) return;
    out.push({ ad: u.ad, tarih: a.tarih, alisverisIsim: a.isim, kategori: a.kategori || "Market", marketAdi: urunMarketi(u, a), birimFiyati: u.birimFiyati, birim: u.birim, fiyat: u.fiyat, miktar: u.miktar, girisModu: u.girisModu, arsivId: a.id, urunId: u.id });
  }));
  return out.sort((x, y) => new Date(x.tarih) - new Date(y.tarih));
}
function favOzetiHesapla(fav, arsiv, urunler) {
  const kay = favGecmisiHesapla(fav.ad, arsiv);
  const son = kay[kay.length - 1] || null;
  const ayni = son ? kay.filter((x) => x.birim === son.birim) : [];
  const onceki = ayni.length > 1 ? ayni[ayni.length - 2] : null;
  const yuzde = son && onceki && onceki.birimFiyati > 0 ? ((son.birimFiyati - onceki.birimFiyati) / onceki.birimFiyati) * 100 : null;
  const fiyatlar = ayni.map((x) => x.birimFiyati);
  return {
    fav, kay, ayni, son, onceki, yuzde,
    hedefAltinda: !!(son && fav.hedef && son.birimFiyati <= fav.hedef + 1e-9),
    enDusuk: fiyatlar.length ? Math.min(...fiyatlar) : null, enYuksek: fiyatlar.length ? Math.max(...fiyatlar) : null,
    ortalama: fiyatlar.length ? fiyatlar.reduce((a, b) => a + b, 0) / fiyatlar.length : null,
    kategori: son ? son.kategori : "Diğer", listede: urunler.some((u) => favAnahtar(u.ad) === favAnahtar(fav.ad)),
  };
}
function favSparkSVG(veri) {
  if (veri.length < 2) return "";
  const W = 64, H = 22, f = veri.map((x) => x.birimFiyati);
  let mn = Math.min(...f), mx = Math.max(...f); if (mx - mn < 0.001) { mn -= 1; mx += 1; }
  const pts = f.map((v, i) => [2 + (i * (W - 4)) / (f.length - 1), 2 + (1 - (v - mn) / (mx - mn)) * (H - 4)]);
  const renk = f[f.length - 1] > f[f.length - 2] + 0.005 ? "var(--ml-coral)" : f[f.length - 1] < f[f.length - 2] - 0.005 ? "var(--ml-green)" : "var(--ml-muted)";
  const son = pts[pts.length - 1];
  return `<svg class="fav-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${renk}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${son[0].toFixed(1)}" cy="${son[1].toFixed(1)}" r="2.2" fill="${renk}"/></svg>`;
}
const favSayiMetni = (n) => { const x = Math.round((Number(n) || 0) * 100) / 100; return String(x).replace(".", ","); };
const favMiktarFmt = (n) => (Number(n) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 });
function favKartHTML(o, acik) {
  const { fav, son, yuzde, hedefAltinda } = o;
  const k = htmlKacis(favAnahtar(fav.ad));
  const br = son ? (buyukBirim(son.birim)) : "";
  const degisim = yuzde === null ? "" : Math.abs(yuzde) < 0.05
    ? `<span class="fav-degisim sabit">– aynı</span>`
    : `<span class="fav-degisim ${yuzde > 0 ? "artti" : "azaldi"}">${yuzde > 0 ? "▲ +" : "▼ "}${tlFmt(yuzde)}%</span>`;
  const paketBilgi = son ? (olcuMu(son.birim) ? `${miktarYaz(son.miktar, son.birim)} · ${tlFmt(son.fiyat)}₺` : son.miktar > 1 ? `${favMiktarFmt(son.miktar)} adet/koli · 1 koli ${tlFmt(son.fiyat)}₺` : "") : "";
  let html = `
  <div class="fav-kart ${hedefAltinda ? "hedefte" : ""} ${acik ? "acik" : ""}">
    <div class="fav-ust" data-action="fav-ac" data-key="${k}" role="button" tabindex="0" aria-expanded="${acik}">
      <div class="fav-sol">
        <div class="fav-ad">${htmlKacis(fav.ad)}</div>
        <div class="fav-alt">${son ? `${tarihKisa(son.tarih)}${son.marketAdi ? ` · ${htmlKacis(son.marketAdi)}` : ""} · ${o.kay.length} kayıt` : "Henüz kayıtlı fiyatı yok"}</div>
        ${paketBilgi ? `<div class="fav-alt">${paketBilgi}</div>` : ""}
      </div>
      <div class="fav-sag">
        ${son ? `<div class="fav-fiyat">${tlFmt(son.birimFiyati)}₺<small>/${br}</small></div>` : ""}
        <div class="fav-sag-alt">${favSparkSVG(o.ayni)}${degisim}</div>
      </div>
    </div>
    <div class="fav-rozetler">
      ${hedefAltinda ? `<span class="fav-rozet hedef">🎯 Hedefin altında (${tlFmt(fav.hedef)}₺)</span>` : fav.hedef ? `<span class="fav-rozet">🎯 Hedef ${tlFmt(fav.hedef)}₺/${br || "birim"}</span>` : ""}
      ${o.listede ? `<span class="fav-rozet listede">✓ Listede</span>` : ""}
      <span class="fav-bosluk"></span>
      ${son ? `<button class="fav-liste-btn" data-action="fav-listeye" data-key="${k}" ${o.listede ? "disabled" : ""}>${o.listede ? "Listede" : "+ Listeye"}</button>` : ""}
    </div>`;
  if (acik) {
    html += `<div class="fav-detay">
      ${o.ayni.length >= 2 ? fiyatGrafigiSVG(o.ayni) : ""}
      ${son ? `<div class="fav-istat">
        <div><span>En düşük</span><b>${tlFmt(o.enDusuk)}₺</b></div>
        <div><span>Ortalama</span><b>${tlFmt(o.ortalama)}₺</b></div>
        <div><span>En yüksek</span><b>${tlFmt(o.enYuksek)}₺</b></div>
      </div>` : ""}
      <div class="fav-hedef">
        <label>🎯 Hedef fiyat${br ? ` (₺/${br})` : ""}</label>
        <input type="text" inputmode="decimal" data-fav-hedef="${k}" placeholder="örn. ${son ? tlFmt(Math.floor(son.birimFiyati * 0.9)) : "50,00"}" value="${fav.hedef ? favSayiMetni(fav.hedef) : ""}" />
        <button data-action="fav-hedef-kaydet" data-key="${k}">Kaydet</button>
        ${fav.hedef ? `<button class="sil" data-action="fav-hedef-sil" data-key="${k}">Kaldır</button>` : ""}
      </div>
      ${o.kay.length ? `<div class="fav-gecmis-baslik">TÜM GEÇMİŞ (${o.kay.length} kayıt) — düzenlemek için birine dokun</div>
      <div class="fav-gecmis">
        ${[...o.kay].reverse().map((x, i, arr) => {
          const onc = arr[i + 1];
          const d = onc && onc.birim === x.birim && onc.birimFiyati > 0 ? ((x.birimFiyati - onc.birimFiyati) / onc.birimFiyati) * 100 : null;
          return `<button data-action="fav-kayit" data-arsiv="${x.arsivId}" data-urun="${x.urunId}">
            <div><div class="t">${new Date(x.tarih).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })}</div><div class="m">${htmlKacis(x.marketAdi || x.alisverisIsim || "")}</div></div>
            <div class="f">${d !== null && Math.abs(d) >= 0.05 ? `<span class="${d > 0 ? "artti" : "azaldi"}">${d > 0 ? "▲" : "▼"}${tlFmt(Math.abs(d))}%</span>` : ""}<b>${tlFmt(x.birimFiyati)}₺/${buyukBirim(x.birim)}</b></div>
          </button>`;
        }).join("")}
      </div>` : ""}
      <button class="fav-cikar" data-action="fav-toggle" data-ad="${htmlKacis(fav.ad)}">☆ Favorilerden çıkar</button>
    </div>`;
  }
  return html + `</div>`;
}
function favSirali(ozetler, tur) {
  const arr = [...ozetler];
  const tarih = (o) => (o.son ? new Date(o.son.tarih).getTime() : 0);
  if (tur === "son") arr.sort((a, b) => tarih(b) - tarih(a));
  else if (tur === "artan") arr.sort((a, b) => (b.yuzde ?? -1e9) - (a.yuzde ?? -1e9));
  else if (tur === "hedef") {
    const puan = (o) => (!o.fav.hedef || !o.son ? 1e9 : (o.son.birimFiyati - o.fav.hedef) / o.fav.hedef);
    arr.sort((a, b) => puan(a) - puan(b));
  } else arr.sort((a, b) => a.fav.ad.localeCompare(b.fav.ad, "tr"));
  return arr;
}
function favSayfaHTML({ favoriler, arsiv, urunler, kayitlar, arama, sirala, grupla, acikKey }) {
  const favSet = new Set(favoriler.map((f) => favAnahtar(f.ad)));
  let html = "";
  const q = (arama || "").trim();
  if (q) {
    const sonuc = kayitlar.filter((k) => aramaEslesir(k.ad, q)).sort((a, b) => aramaPuani(a.ad, q) - aramaPuani(b.ad, q) || a.ad.localeCompare(b.ad, "tr")).slice(0, 12);
    const yeniAd = q.length > 1 && !kayitlar.some((k) => favAnahtar(k.ad) === favAnahtar(q));
    html += `<div class="fav-arama-sonuc">${!sonuc.length && !yeniAd ? `<div class="fav-bos-sonuc">Eşleşen ürün yok</div>` : ""}
      ${sonuc.map((k) => {
        const dolu = favSet.has(favAnahtar(k.ad));
        return `<button class="fav-arama-satir" data-action="fav-toggle" data-ad="${htmlKacis(k.ad)}">
          <span class="fav-yildiz ${dolu ? "dolu" : ""}">${dolu ? FAV_YILDIZ_DOLU : FAV_YILDIZ}</span>
          <span class="ad">${htmlKacis(k.ad)}</span>
          <span class="f">${k.birimFiyati > 0 ? `${tlFmt(k.birimFiyati)}₺/${buyukBirim(k.birim)}` : ""}</span>
        </button>`;
      }).join("")}
      ${yeniAd ? `<button class="fav-arama-satir" data-action="fav-toggle" data-ad="${htmlKacis(q)}"><span class="fav-yildiz">${FAV_YILDIZ}</span><span class="ad">“${htmlKacis(q)}” adını favoriye ekle</span><span class="f">yeni</span></button>` : ""}
    </div>`;
  }
  if (!favoriler.length) {
    return html + `<div class="fav-bos"><b>★ Henüz favori ürün yok</b>Yukarıdan ürün arayıp yıldıza dokun. Alışveriş listesinde, Ürün ekle penceresinde ve Geçmiş › Fiyatlar'da ürün adlarının yanındaki ☆ ile de ekleyebilirsin.</div>`;
  }
  const ozetler = favoriler.map((f) => favOzetiHesapla(f, arsiv, urunler));
  const hedefteler = ozetler.filter((o) => o.hedefAltinda);
  if (hedefteler.length) html += `<div class="fav-uyari">🎯 <b>${hedefteler.length}</b> favori ürün hedef fiyatının altında: ${hedefteler.map((o) => htmlKacis(o.fav.ad)).join(", ")}</div>`;
  const chip = (tur, ad) => `<button class="${sirala === tur ? "active" : ""}" data-action="fav-sirala" data-tur="${tur}">${ad}</button>`;
  html += `<div class="fav-araclar">
    <div class="fav-sirala">${chip("ad", "A–Z")}${chip("son", "Son alınan")}${chip("artan", "En çok artan")}${chip("hedef", "Hedefe yakın")}</div>
    <button class="fav-grupla ${grupla ? "active" : ""}" data-action="fav-grupla" aria-pressed="${grupla}">Kategoriye göre</button>
  </div>`;
  const sirali = favSirali(ozetler, sirala);
  const kart = (o) => favKartHTML(o, acikKey === favAnahtar(o.fav.ad));
  if (grupla) {
    const gruplar = {};
    sirali.forEach((o) => { (gruplar[o.kategori] = gruplar[o.kategori] || []).push(o); });
    Object.keys(gruplar).sort((a, b) => a.localeCompare(b, "tr")).forEach((g) => {
      html += `<div class="fav-grup-baslik">${htmlKacis(g)} <span>${gruplar[g].length}</span></div>` + gruplar[g].map(kart).join("");
    });
  } else html += sirali.map(kart).join("");
  return html;
}

// Bir ürünün birim fiyatının zaman içindeki değişimi (çizgi grafik, SVG metni)
function fiyatGrafigiSVG(kayitlarHam) {
  const kayitlar = kayitlarHam.filter((k) => k.birimFiyati > 0).sort((a, b) => new Date(a.tarih) - new Date(b.tarih));
  if (kayitlar.length < 2) return "";
  const birim = kayitlar[kayitlar.length - 1].birim;
  const veri = kayitlar.filter((k) => k.birim === birim);
  if (veri.length < 2) return "";
  const W = 320, H = 132, sol = 8, sag = 8, ust = 18, alt = 22;
  const t0 = new Date(veri[0].tarih).getTime(), t1 = new Date(veri[veri.length - 1].tarih).getTime();
  const fiyatlar = veri.map((k) => k.birimFiyati);
  let fMin = Math.min(...fiyatlar), fMax = Math.max(...fiyatlar);
  if (fMax - fMin < 0.01) { fMin = fMin * 0.9; fMax = fMax * 1.1 || 1; }
  const x = (t) => (t1 === t0 ? W / 2 : sol + ((t - t0) / (t1 - t0)) * (W - sol - sag));
  const y = (f) => ust + (1 - (f - fMin) / (fMax - fMin)) * (H - ust - alt);
  const noktalar = veri.map((k) => [x(new Date(k.tarih).getTime()), y(k.birimFiyati), k]);
  const yol = noktalar.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const alan = `${yol} L${noktalar[noktalar.length - 1][0].toFixed(1)},${H - alt} L${noktalar[0][0].toFixed(1)},${H - alt} Z`;
  const enDusuk = noktalar.reduce((a, b) => (b[2].birimFiyati < a[2].birimFiyati ? b : a));
  const enYuksek = noktalar.reduce((a, b) => (b[2].birimFiyati > a[2].birimFiyati ? b : a));
  const etiket = ([px, py, k], yukari) => {
    const anchor = px < 50 ? "start" : px > W - 50 ? "end" : "middle";
    return `<text x="${px.toFixed(1)}" y="${(yukari ? py - 7 : py + 14).toFixed(1)}" text-anchor="${anchor}" font-size="10" font-weight="700" fill="currentColor">${tlFmt(k.birimFiyati)}₺</text>`;
  };
  return `
    <div class="ml-grafik">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fiyat değişimi grafiği">
        <path d="${alan}" fill="var(--ml-green)" opacity="0.10"></path>
        <path d="${yol}" fill="none" stroke="var(--ml-green)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"></path>
        ${noktalar.map(([px, py, k]) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="var(--ml-card)" stroke="var(--ml-green)" stroke-width="2"><title>${tarihKisa(k.tarih)} · ${tlFmt(k.birimFiyati)}₺${k.marketAdi ? " · " + htmlKacis(k.marketAdi) : ""}</title></circle>`).join("")}
        ${etiket(enYuksek, true)}
        ${enDusuk !== enYuksek ? etiket(enDusuk, enDusuk[1] > H - alt - 16) : ""}
        <text x="${sol}" y="${H - 6}" font-size="9.5" fill="var(--ml-muted)">${tarihKisa(veri[0].tarih)}</text>
        <text x="${W - sag}" y="${H - 6}" font-size="9.5" fill="var(--ml-muted)" text-anchor="end">${tarihKisa(veri[veri.length - 1].tarih)}</text>
      </svg>
    </div>`;
}

// Aylık harcama özeti kartı (HTML metni)
function ozetKartHTML(arsiv, seciliHam) {
  const aylar = {};
  arsiv.forEach((a) => {
    const k = ayAnahtari(a.tarih);
    if (!aylar[k]) aylar[k] = { toplam: 0, adet: 0, kategori: {}, market: {} };
    const ay = aylar[k];
    ay.adet += 1;
    const kat = a.kategori || "Market";
    a.urunler.forEach((u) => {
      const t = u.satirToplami || 0;
      ay.toplam += t;
      ay.kategori[kat] = (ay.kategori[kat] || 0) + t;
      const m = urunMarketi(u, a) || "Belirtilmemiş";
      ay.market[m] = (ay.market[m] || 0) + t;
    });
  });
  const anahtarlar = Object.keys(aylar).sort();
  if (!anahtarlar.length) return "";
  const buAy = ayAnahtari(new Date());
  const secili = seciliHam || (aylar[buAy] ? buAy : anahtarlar[anahtarlar.length - 1]);
  const v = aylar[secili] || { toplam: 0, adet: 0, kategori: {}, market: {} };
  const onceki = aylar[ayKaydir(secili, -1)];
  let kiyas = "";
  if (onceki && onceki.toplam > 0) {
    const yz = ((v.toplam - onceki.toplam) / onceki.toplam) * 100;
    kiyas = Math.abs(yz) < 0.5 ? " · geçen ayla aynı" : ` · geçen aya göre <span class="${yz > 0 ? "pahali" : "ucuz"}">${yz > 0 ? "▲" : "▼"} %${Math.abs(yz).toFixed(0)}</span>`;
  }
  const son6 = [-5, -4, -3, -2, -1, 0].map((n) => ayKaydir(secili, n));
  const enBuyuk = Math.max(1, ...son6.map((k) => (aylar[k] ? aylar[k].toplam : 0)));
  const dagilim = (obj, mor) => {
    const satir = Object.entries(obj).sort((a, b) => b[1] - a[1]);
    const ustler = satir.slice(0, 5), diger = satir.slice(5).reduce((s, [, t]) => s + t, 0);
    if (diger > 0) ustler.push(["Diğer", diger]);
    const max = Math.max(1, ...ustler.map(([, t]) => t));
    return ustler.map(([ad, t]) => `
      <div class="dagilim-satir"><span class="ad">${htmlKacis(ad)}</span><span class="tutar">${tlFmt(t)}₺</span>
      <span class="bar"><i class="${mor ? "mor" : ""}" style="width:${Math.max(3, (t / max) * 100).toFixed(1)}%"></i></span></div>`).join("");
  };
  return `
    <div class="ozet-kart">
      <div class="ozet-ust">
        <button class="ozet-ok" data-action="ozet-ay" data-ay="${ayKaydir(secili, -1)}" ${secili <= anahtarlar[0] ? "disabled" : ""} aria-label="Önceki ay">‹</button>
        <span class="ozet-ay">${ayAdi(secili)}</span>
        <button class="ozet-ok" data-action="ozet-ay" data-ay="${ayKaydir(secili, 1)}" ${secili >= buAy ? "disabled" : ""} aria-label="Sonraki ay">›</button>
      </div>
      <div class="ozet-toplam">${tlFmt(v.toplam)}₺</div>
      <div class="ozet-alt">${v.adet} alışveriş${kiyas}</div>
      <div class="cubuk-grafik fo-grafik">
        ${son6.map((k) => { const t = aylar[k] ? aylar[k].toplam : 0; return `<button class="cubuk ${k === secili ? "secili" : ""}" data-action="ozet-ay" data-ay="${k}" title="${ayAdi(k)}: ${tlFmt(t)}₺"><b>${t > 0 ? kisaTL(t) : ""}</b><i style="height:${((t / enBuyuk) * 100).toFixed(1)}%"></i><span>${ayAdi(k, true)}</span></button>`; }).join("")}
      </div>
      ${ayHarcamaGrafigiHTML(arsiv, secili)}
      ${v.toplam > 0 ? `
      <div class="dagilim"><p class="dagilim-baslik">Kategoriye göre</p>${dagilim(v.kategori, false)}</div>
      <div class="dagilim"><p class="dagilim-baslik">Markete göre</p>${dagilim(v.market, true)}</div>` : `<div class="ozet-alt" style="margin-top:10px;">Bu ay kayıtlı alışveriş yok.</div>`}
    </div>`;
}

// Aynı ürünün farklı marketlerdeki son fiyatları (HTML metni)
function marketKarsilastirmaHTML(gruplar) {
  const sonuc = [], kazanan = {};
  Object.values(gruplar).forEach((kayitlar) => {
    const birim = kayitlar[kayitlar.length - 1].birim;
    const sonFiyat = {};
    kayitlar.forEach((k) => {
      if (k.birim !== birim || !k.marketAdi || !(k.birimFiyati > 0)) return;
      const m = k.marketAdi.trim();
      if (!sonFiyat[m] || new Date(k.tarih) >= new Date(sonFiyat[m].tarih)) sonFiyat[m] = k;
    });
    const liste = Object.entries(sonFiyat).map(([m, k]) => ({ market: m, fiyat: k.birimFiyati })).sort((a, b) => a.fiyat - b.fiyat);
    if (liste.length < 2) return;
    const enPahali = liste[liste.length - 1];
    const tasarruf = enPahali.fiyat > 0 ? ((enPahali.fiyat - liste[0].fiyat) / enPahali.fiyat) * 100 : 0;
    sonuc.push({ ad: kayitlar[kayitlar.length - 1].ad, birim, liste, tasarruf });
    kazanan[liste[0].market] = (kazanan[liste[0].market] || 0) + 1;
  });
  if (!sonuc.length) return `<div class="ml-bos"><b>Henüz karşılaştırma yok</b>Aynı ürünü en az iki farklı markette aldığında burada hangisinin daha ucuz olduğu görünür.</div>`;
  sonuc.sort((a, b) => b.tasarruf - a.tasarruf);
  return `
    <p class="ml-bolum-baslik">En sık ucuz çıkan marketler</p>
    <div class="market-ozet">${Object.entries(kazanan).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<span>${htmlKacis(m)} · ${n} üründe</span>`).join("")}</div>
    <p class="ml-bolum-baslik" style="margin-top:6px;">Ürün ürün karşılaştırma <span style="font-weight:500; color:var(--ml-muted); font-size:11px;">(her marketteki son fiyat)</span></p>
    <div class="ml-kart-liste">
      ${sonuc.map((r) => `
        <div class="mk-satir">
          <div class="mk-ust"><span class="mk-ad">${htmlKacis(r.ad)}</span>${r.tasarruf >= 1 ? `<span class="mk-tasarruf">%${r.tasarruf.toFixed(0)} fark</span>` : ""}</div>
          <div class="mk-fiyatlar">${r.liste.map((x, i) => `<span class="mk-fiyat ${i === 0 ? "en-ucuz" : ""}">${i === 0 ? "✓ " : ""}${htmlKacis(x.market)} ${tlFmt(x.fiyat)}₺/${buyukBirim(r.birim)}</span>`).join("")}</div>
        </div>`).join("")}
    </div>`;
}

// Eklerken fiyat ipucu (son alış / en ucuz) — HTML metni
function fiyatIpucuHTML(grup, birim, guncelBirimFiyati) {
  if (!grup || !grup.length) return "";
  const be = (b) => (buyukBirim(b));
  const son = grup[grup.length - 1];
  const satirlar = [];
  if (guncelBirimFiyati > 0 && son.birim === birim && son.birimFiyati > 0) {
    const yz = ((guncelBirimFiyati - son.birimFiyati) / son.birimFiyati) * 100;
    const fark = Math.abs(yz) < 0.5 ? `<b>Son alışla aynı fiyat</b>`
      : yz > 0 ? `Son alıştan <span class="pahali">%${tlFmt(yz).replace(/,00$/, "")} pahalı</span>`
      : `Son alıştan <span class="ucuz">%${tlFmt(-yz).replace(/,00$/, "")} ucuz</span>`;
    satirlar.push(`${fark} <span style="white-space:nowrap;">(son: ${tlFmt(son.birimFiyati)}₺/${be(son.birim)}${son.marketAdi ? ` · ${htmlKacis(son.marketAdi)}` : ""})</span>`);
  } else {
    satirlar.push(`Son alış: <b>${tlFmt(son.birimFiyati)}₺/${be(son.birim)}</b>${son.marketAdi ? ` · ${htmlKacis(son.marketAdi)}` : ""} · ${tarihKisa(son.tarih)}`);
  }
  const ayni = grup.filter((k) => k.birim === birim);
  if (ayni.length > 1) {
    const enUcuz = ayni.reduce((a, b) => (b.birimFiyati < a.birimFiyati ? b : a));
    const karsi = guncelBirimFiyati > 0 ? guncelBirimFiyati : son.birimFiyati;
    if (enUcuz.birimFiyati < karsi * 0.995) satirlar.push(`En ucuzu: <span class="ucuz">${tlFmt(enUcuz.birimFiyati)}₺/${be(enUcuz.birim)}</span>${enUcuz.marketAdi ? ` · ${htmlKacis(enUcuz.marketAdi)}` : ""} · ${tarihKisa(enUcuz.tarih)}`);
  }
  return satirlar.join("<br>");
}

// En sık alınan (ve şu an listede olmayan) ürün adları
function sikAlinanlar(arsiv, urunler, adet = 10) {
  const sayac = new Map();
  arsiv.forEach((a) => a.urunler.forEach((u) => {
    if (!u.ad || u.ad === "Ürün") return;
    const k = u.ad.trim().toLocaleLowerCase("tr");
    const v = sayac.get(k) || { ad: u.ad.trim(), n: 0, son: 0 };
    v.n += 1;
    const t = new Date(a.tarih).getTime();
    if (t >= v.son) { v.son = t; v.ad = u.ad.trim(); }
    sayac.set(k, v);
  }));
  const listede = new Set(urunler.map((u) => (u.ad || "").trim().toLocaleLowerCase("tr")));
  return [...sayac.entries()].filter(([k, v]) => v.n >= 2 && !listede.has(k))
    .sort((a, b) => b[1].n - a[1].n || b[1].son - a[1].son).slice(0, adet).map(([, v]) => v.ad);
}

// Kayıtlı alışveriş filtresi
const arsivFiltreUyar = (a, f) => {
  if (f.kategori && (a.kategori || "Market") !== f.kategori) return false;
  if (f.ay && ayAnahtari(a.tarih) !== f.ay) return false;
  if (f.market) {
    const fm = aramaMetni(f.market);
    if (!(aramaMetni(arsivMarketi(a)) === fm || a.urunler.some((u) => aramaMetni(urunMarketi(u, a)) === fm))) return false;
  }
  return true;
};

// Excel'de açılan CSV (Türkçe Excel: ";" ayırıcı, virgüllü ondalık, BOM)
function excelCSV(arsiv) {
  const say = (n, o = 2) => (Number(n) || 0).toFixed(o).replace(".", ",");
  const hucre = (v) => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const satirlar = [["Tarih", "Alışveriş", "Kategori", "Market", "Ürün", "Birim", "Miktar", "Kaç tane", "Paket fiyatı (TL)", "Birim fiyatı (TL)", "Birim fiyatı türü", "Satır toplamı (TL)", "Başkası için", "Kimin için"]];
  [...arsiv].sort((a, b) => new Date(a.tarih) - new Date(b.tarih)).forEach((a) => {
    const tarih = new Date(a.tarih).toLocaleDateString("tr-TR");
    a.urunler.forEach((u) => satirlar.push([
      tarih, a.isim, a.kategori || "Market", urunMarketi(u, a), u.ad, u.birim === "gram" ? "gram" : u.birim === "litre" ? "litre" : "adet",
      say(u.miktar, 0), u.kacTane, say(u.fiyat), say(u.birimFiyati), "TL/" + buyukBirim(u.birim),
      say(u.satirToplami), u.baskasiAdet || 0, u.kimIcin || "",
    ]));
  });
  return "\uFEFF" + satirlar.map((r) => r.map(hucre).join(";")).join("\r\n");
}

/* ============ ÜRÜN ADLARI: benzerlerini bul, birleştir, düzelt ============ */
// Karşılaştırma için adı sadeleştirir: büyük/küçük harf, Türkçe karakter, noktalama ve birim yazımı farkları silinir.
// "Kayın Su 2x5LT" ve "kayın su 2 x 5 L" → "kayin su 2x5l"
function adNormal(ad) {
  return aramaMetni(ad)
    .replace(/[×*]/g, "x")
    .replace(/(\d)\s*[,.]\s*(\d)/g, "$1.$2")
    .replace(/(\d)\s*x\s*(\d)/g, "$1x$2")
    .replace(/(\d)\s*(litre|lt|l)\b/g, "$1l")
    .replace(/(\d)\s*(kilogram|kilo|kg)\b/g, "$1kg")
    .replace(/(\d)\s*(gram|gr|g)\b/g, "$1g")
    .replace(/(\d)\s*(ml)\b/g, "$1ml")
    .replace(/(\d)\s*(cl)\b/g, "$1cl")
    .replace(/(\d)\s*(adet|ad)\b/g, "$1ad")
    .replace(/(\d)\s*'?\s*(lü|lu|li|lı|luk|lik)\b/g, "$1li")
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ").trim();
}
function adMesafe(a, b) { // Levenshtein
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  let onceki = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const simdiki = [i];
    for (let j = 1; j <= b.length; j++) simdiki[j] = Math.min(onceki[j] + 1, simdiki[j - 1] + 1, onceki[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    onceki = simdiki;
  }
  return onceki[b.length];
}
function adlarBenzerMi(a, b) {
  if (a.sikisik === b.sikisik || a.sirali === b.sirali) return true;
  // Rakamlar farklıysa (1L / 5L, 250ml / 330ml) farklı ürün sayılır
  if (a.rakamlar !== b.rakamlar) return false;
  // "tuzlu / tuzsuz", "şekerli / şekersiz" gibi zıt anlamlı kelimeler farklı üründür
  const ka = a.normal.split(" "), kb = b.normal.split(" ");
  const sadeceA = ka.filter((k) => !kb.includes(k)), sadeceB = kb.filter((k) => !ka.includes(k));
  const zit = (x, y) => /l[iu]k?$/.test(x) && /s[iu]z$/.test(y) && x.replace(/l[iu]k?$/, "") === y.replace(/s[iu]z$/, "");
  if (sadeceA.some((x) => sadeceB.some((y) => zit(x, y) || zit(y, x)))) return false;
  const uzun = Math.max(a.sikisik.length, b.sikisik.length);
  if (Math.min(a.sikisik.length, b.sikisik.length) < 5) return false;
  return adMesafe(a.sikisik, b.sikisik) <= (uzun >= 12 ? 2 : 1);
}
// Kayıtlardaki her farklı ürün adı için özet: kaç kez alındı, son fiyat, marketler
function urunAdiIstatistik(arsiv, urunler, urunGecmisi) {
  const harita = new Map();
  const ekle = (u, tarih, market, sayilsin) => {
    if (!u.ad || u.ad === "Ürün") return;
    const key = u.ad.trim().toLocaleLowerCase("tr");
    let v = harita.get(key);
    if (!v) {
      const n = adNormal(u.ad);
      v = { key, ad: u.ad.trim(), adet: 0, birimler: new Set(), marketler: new Set(), son: null, sonT: -1, normal: n, sikisik: n.replace(/\s/g, ""), sirali: n.split(" ").sort().join(" "), rakamlar: (n.match(/\d+(\.\d+)?/g) || []).join("|") };
      harita.set(key, v);
    }
    if (sayilsin) v.adet += 1;
    if (u.birim) v.birimler.add(u.birim);
    if (market) v.marketler.add(market);
    const t = tarih ? new Date(tarih).getTime() : 0;
    if (u.birimFiyati > 0 && t >= v.sonT) { v.sonT = t; v.son = u; v.ad = u.ad.trim(); }
  };
  arsiv.forEach((a) => a.urunler.forEach((u) => ekle(u, a.tarih, urunMarketi(u, a), true)));
  urunler.forEach((u) => ekle(u, Date.now(), (u.marketAdi || "").trim(), true));
  (urunGecmisi || []).forEach((n) => ekle({ ad: n }, 0, "", false));
  return [...harita.values()];
}
function benzerAdGruplari(liste, farkliImzalar, benzerMi = adlarBenzerMi) {
  const ana = liste.map((_, i) => i);
  const bul = (i) => (ana[i] === i ? i : (ana[i] = bul(ana[i])));
  for (let i = 0; i < liste.length; i++)
    for (let j = i + 1; j < liste.length; j++)
      if (benzerMi(liste[i], liste[j])) ana[bul(j)] = bul(i);
  const gruplar = {};
  liste.forEach((v, i) => { const r = bul(i); (gruplar[r] = gruplar[r] || []).push(v); });
  const yasak = new Set(farkliImzalar || []);
  return Object.values(gruplar)
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, "tr")))
    .filter((g) => !yasak.has(adGrupImzasi(g.map((v) => v.key))));
}
const adGrupImzasi = (keys) => [...keys].sort().join("|");

/* ---- Market / mağaza adları ---- */
function marketNormalBilgi(ad) {
  const n = adNormal(ad);
  const sikisik = n.replace(/\s/g, "");
  return { normal: n, sikisik, sirali: n.split(" ").sort().join(" "), koksuz: sikisik.replace(/\d+$/, ""), rakamlar: (n.match(/\d+(\.\d+)?/g) || []).join("|") };
}
// Her farklı market adı için özet: kaç alışverişte geçti, toplam harcama, son tarih
function marketIstatistik(arsiv, urunler, elleAdlar) {
  const harita = new Map();
  const al = (ad) => {
    const key = ad.trim().toLocaleLowerCase("tr");
    let v = harita.get(key);
    if (!v) { v = { key, ad: ad.trim(), adet: 0, kalem: 0, toplam: 0, listede: 0, sonT: -1, ...marketNormalBilgi(ad) }; harita.set(key, v); }
    return v;
  };
  arsiv.forEach((a) => {
    const t = new Date(a.tarih).getTime();
    const buAlisveris = new Set();
    const am = arsivMarketi(a);
    if (am) buAlisveris.add(al(am));
    a.urunler.forEach((u) => {
      const m = urunMarketi(u, a);
      if (!m) return;
      const v = al(m);
      buAlisveris.add(v);
      v.kalem += 1; v.toplam += u.satirToplami || 0;
    });
    buAlisveris.forEach((v) => { v.adet += 1; if (t >= v.sonT) { v.sonT = t; } });
  });
  urunler.forEach((u) => { if ((u.marketAdi || "").trim()) al(u.marketAdi).listede += 1; });
  (elleAdlar || []).forEach((m) => { if ((m || "").trim()) al(m).elle = true; }); // Adlar ekranında elle eklenenler
  // Görünen ad: en çok kullanılan yazım
  return [...harita.values()];
}
function marketlerBenzerMi(a, b) {
  if (a.sikisik === b.sikisik || a.sirali === b.sirali) return true;
  if (a.koksuz.length >= 3 && a.koksuz === b.koksuz) return true; // "Gimat Gross" / "Gimat Gross2" (şube numarası olabilir — sen karar ver)
  const kisa = a.normal.length <= b.normal.length ? a : b, uzun = kisa === a ? b : a;
  const kk = kisa.normal.split(" "), uk = uzun.normal.split(" ");
  if (kk.some((k) => k.length >= 3) && kk.every((k) => uk.includes(k))) return true; // "File" / "File Ayyıldız Menderes"
  if (a.rakamlar !== b.rakamlar) return false;
  if (Math.min(a.sikisik.length, b.sikisik.length) < 4) return false;
  return adMesafe(a.sikisik, b.sikisik) <= (Math.max(a.sikisik.length, b.sikisik.length) >= 10 ? 2 : 1);
}
function marketBilgisi(v) {
  const p = [];
  p.push(v.adet ? `${v.adet} alışveriş` : v.listede ? "sadece listede" : "elle eklendi, henüz alışveriş yok");
  if (v.toplam > 0) p.push(`${tlFmt(v.toplam)}₺`);
  if (v.sonT > 0) p.push(`son: ${tarihKisa(v.sonT)}`);
  if (v.listede) p.push(`listede ${v.listede}`);
  return p.join(" · ");
}
// Seçili market adlarını tek ada çevirir: ürünlerin market alanı ve alışveriş adlarındaki market kısmı
function marketleriDegistir({ arsiv, urunler }, keys, yeniAdHam) {
  const yeniAd = (yeniAdHam || "").trim().replace(/\s+/g, " ");
  const set = new Set(keys);
  const eslesir = (m) => m && set.has(m.trim().toLocaleLowerCase("tr"));
  let sayi = 0;
  const yeniArsiv = arsiv.map((a) => {
    let isim = a.isim;
    const am = arsivMarketi(a);
    if (eslesir(am) && am !== yeniAd) { const i = isim.lastIndexOf(am); isim = isim.slice(0, i) + yeniAd + isim.slice(i + am.length); sayi++; }
    const yeniUrunler = a.urunler.map((u) => (eslesir(u.marketAdi) && u.marketAdi !== yeniAd ? (sayi++, { ...u, marketAdi: yeniAd }) : u));
    return { ...a, isim, urunler: yeniUrunler };
  });
  const yeniListe = urunler.map((u) => (eslesir(u.marketAdi) && u.marketAdi !== yeniAd ? (sayi++, { ...u, marketAdi: yeniAd }) : u));
  return { arsiv: yeniArsiv, urunler: yeniListe, sayi };
}
function adBilgisi(v) {
  const p = [];
  p.push(v.adet ? `${v.adet} kayıt` : "elle eklendi / sadece öneri listesinde");
  if (v.son) p.push(`${tlFmt(v.son.birimFiyati)}₺/${buyukBirim(v.son.birim)}`);
  if (v.marketler.size) p.push([...v.marketler].slice(0, 2).join(", ") + (v.marketler.size > 2 ? "…" : ""));
  return p.join(" · ");
}
// Ekranın tamamı (HTML metni). Düğmeler data-action ile çalışır.
function adlarEkraniHTML({ liste, gruplar, arama, secili, duzenlenen, tur = "urun" }) {
  const market = tur === "market";
  const bilgi = market ? marketBilgisi : adBilgisi;
  const seciliSet = new Set(secili || []);
  const grupKarti = (g, gi, secimModu) => {
    const birimFarkli = !market && new Set(g.flatMap((v) => [...v.birimler])).size > 1;
    return `
      <div class="ad-grup" data-grup="${gi}">
        ${g.map((v, i) => `
          <label class="ad-secenek">
            <input type="radio" name="adg-${gi}" value="${htmlKacis(v.ad)}" ${i === 0 ? "checked" : ""} />
            <span class="ad-metin"><b>${htmlKacis(v.ad)}</b><small>${bilgi(v)}</small></span>
          </label>`).join("")}
        <label class="ad-secenek">
          <input type="radio" name="adg-${gi}" value="__ozel" />
          <input type="text" class="ad-ozel" placeholder="ya da doğru adı kendin yaz" autocomplete="off" />
        </label>
        ${birimFarkli ? `<div class="ad-uyari">Dikkat: bu adların bazıları gram, bazıları adet ile kaydedilmiş. Birleştirince fiyat karşılaştırmasında aynı ürün sayılırlar.</div>` : ""}
        <div class="ad-butonlar">
          ${secimModu
            ? `<button class="ad-ikincil" data-action="ad-secim-temizle">Seçimi bırak</button>`
            : `<button class="ad-ikincil" data-action="ad-farkli" data-keys="${htmlKacis(JSON.stringify(g.map((v) => v.key)))}">Bunlar farklı</button>`}
          <button class="ad-ana" data-action="ad-birlestir" data-keys="${htmlKacis(JSON.stringify(g.map((v) => v.key)))}">Seçili adla birleştir</button>
        </div>
      </div>`;
  };
  const q = (arama || "").trim();
  const filtreli = liste.filter((v) => !q || aramaEslesir(v.ad, q)).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const seciliVeriler = liste.filter((v) => seciliSet.has(v.key)).sort((a, b) => b.adet - a.adet);
  return `
    <div class="ad-tur" role="tablist">
      <button class="${market ? "" : "active"}" data-action="ad-tur" data-tur="urun">Ürün adları</button>
      <button class="${market ? "active" : ""}" data-action="ad-tur" data-tur="market">Market adları</button>
    </div>
    <p class="ad-aciklama">${market
      ? `Aynı mağaza farklı yazıldıysa (ör. "Bim" / "BİM", "File" / "File Ayyıldız") market karşılaştırması ve harcama özeti bölünür. Birleştirdiğin adlar tüm alışverişlerde, alışveriş adlarındaki market kısmı dahil, tek ada dönüşür. Sonu rakamla biten adlar (ör. "Gimat Gross2") farklı şubeler olabilir; emin değilsen "Bunlar farklı" de.`
      : `Aynı ürün farklı yazıldıysa (ör. "Kayın Su 2x5L" / "kayın su 2x5lt") fiyat geçmişi bölünür. Burada birleştirdiğin adlar tüm geçmişte, listede ve önerilerde tek ada dönüşür.`}</p>
    <div class="ad-ekle">
      <div class="ad-ekle-kutu">
        <input type="text" class="ad-ekle-input" placeholder="${market ? "Yeni market / mağaza adı ekle" : "Yeni ürün adı ekle"}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" role="combobox" aria-autocomplete="list" aria-expanded="false" />
        <div class="ad-ekle-oneri" role="listbox" aria-label="Mevcut adlardan öneriler"></div>
      </div>
      <button class="ad-ana" data-action="ad-ekle">+ Ekle</button>
    </div>
    <p class="ad-baslik">Benzer görünenler ${gruplar.length ? `<span>${gruplar.length} grup</span>` : ""}</p>
    ${gruplar.length ? gruplar.map((g, gi) => grupKarti(g, gi, false)).join("") : `<div class="ad-bos">Birbirine benzeyen ${market ? "market adı" : "ad"} bulunamadı 👍<br><small>Gözden kaçan varsa aşağıdaki listeden seçerek birleştirebilirsin.</small></div>`}

    <p class="ad-baslik" style="margin-top:18px;">${market ? "Tüm market adları" : "Tüm ürün adları"} <span>${liste.length}</span></p>
    <p class="ad-aciklama" style="margin-top:-4px;">Düzeltmek için ✏️'ye dokun. Birleştirmek istediklerini soldaki kutularla seç. Henüz hiç kullanılmamış adları 🗑️ ile silebilirsin.</p>
    ${seciliVeriler.length >= 2 ? `<p class="ad-baslik" style="margin-top:4px;">Seçtiklerin <span>${seciliVeriler.length}</span></p>${grupKarti(seciliVeriler, "s", true)}` : seciliVeriler.length === 1 ? `<div class="ad-ipucu">Birleştirmek için en az bir ad daha seç.</div>` : ""}
    <div class="ad-liste">
      ${filtreli.length ? filtreli.map((v) => duzenlenen === v.key ? `
        <div class="ad-satir duzenle">
          <input type="text" class="ad-yeni" value="${htmlKacis(v.ad)}" autocomplete="off" />
          <button class="ad-ikincil" data-action="ad-duzenle-iptal">Vazgeç</button>
          <button class="ad-ana" data-action="ad-duzenle-kaydet" data-key="${htmlKacis(v.key)}">Kaydet</button>
        </div>` : `
        <div class="ad-satir">
          <button class="ad-kutu ${seciliSet.has(v.key) ? "dolu" : ""}" data-action="ad-sec" data-key="${htmlKacis(v.key)}" aria-label="Seç" aria-pressed="${seciliSet.has(v.key)}">${seciliSet.has(v.key) ? "✓" : ""}</button>
          <span class="ad-metin"><b>${htmlKacis(v.ad)}</b><small>${bilgi(v)}</small></span>
          <button class="ad-kalem" data-action="ad-duzenle-ac" data-key="${htmlKacis(v.key)}" aria-label="Adı düzelt">✏️</button>
          ${!v.adet && !v.listede ? `<button class="ad-kalem" data-action="ad-sil" data-key="${htmlKacis(v.key)}" aria-label="Adı sil">🗑️</button>` : ""}
        </div>`).join("") : `<div class="ad-bos">“${htmlKacis(q)}” ile eşleşen ad yok.</div>`}
    </div>`;
}
// Seçili adları tek ada çevirir; verinin yeni halini döner (kaç kayıt değişti bilgisiyle)
function adlariDegistir({ arsiv, urunler, urunGecmisi }, keys, yeniAdHam) {
  const yeniAd = (yeniAdHam || "").trim().replace(/\s+/g, " ");
  const set = new Set(keys);
  let sayi = 0;
  const degistir = (u) => {
    if (u.ad && set.has(u.ad.trim().toLocaleLowerCase("tr")) && u.ad !== yeniAd) { sayi++; return { ...u, ad: yeniAd }; }
    return u;
  };
  const yeniArsiv = arsiv.map((a) => ({ ...a, urunler: a.urunler.map(degistir) }));
  const yeniUrunler = urunler.map(degistir);
  const yk = yeniAd.toLocaleLowerCase("tr");
  let eklendi = false;
  const yeniGecmis = [];
  (urunGecmisi || []).forEach((n) => {
    const k = n.trim().toLocaleLowerCase("tr");
    if (set.has(k) || k === yk) { if (!eklendi) { yeniGecmis.push(yeniAd); eklendi = true; } }
    else yeniGecmis.push(n);
  });
  if (!eklendi) yeniGecmis.unshift(yeniAd);
  return { arsiv: yeniArsiv, urunler: yeniUrunler, urunGecmisi: yeniGecmis, sayi };
}

/* ============ FİYAT DEĞİŞİMİ ÖZETİ (Fiyatlar sekmesi) ============ */
// Her ürünün her alışında, aynı ürünün bir önceki alışına göre birim fiyatı ne kadar değişti?
// Değişimler alışın yapıldığı aya yazılır; ayın değeri o ayki değişimlerin ortalamasıdır.
function fiyatDegisimleri(gruplar) {
  const aylar = {};
  Object.values(gruplar).forEach((kayitlar) => {
    const sirali = [...kayitlar].sort((a, b) => new Date(a.tarih) - new Date(b.tarih));
    const sonBirim = {};
    sirali.forEach((k) => {
      if (!(k.birimFiyati > 0)) return;
      const onceki = sonBirim[k.birim];
      if (onceki && onceki.birimFiyati > 0) {
        const yuzde = ((k.birimFiyati - onceki.birimFiyati) / onceki.birimFiyati) * 100;
        const ay = ayAnahtari(k.tarih);
        (aylar[ay] = aylar[ay] || []).push({ ad: k.ad, yuzde, onceki, sonraki: k });
      }
      sonBirim[k.birim] = k;
    });
  });
  // Aynı ay içinde aynı ürün birden çok kez alındıysa sadece ayın son alışı sayılır
  Object.keys(aylar).forEach((ay) => {
    const son = new Map();
    aylar[ay].forEach((d) => { const key = d.ad.trim().toLocaleLowerCase("tr"); const m = son.get(key); if (!m || new Date(d.sonraki.tarih) >= new Date(m.sonraki.tarih)) son.set(key, d); });
    aylar[ay] = [...son.values()];
  });
  return aylar;
}
function ortalamaDegisim(liste) {
  if (!liste || !liste.length) return null;
  const s = liste.map((d) => d.yuzde).sort((a, b) => a - b);
  const kes = s.length >= 10 ? Math.floor(s.length * 0.1) : 0; // uç değerler ortalamayı bozmasın
  const orta = s.slice(kes, s.length - kes);
  return orta.reduce((a, b) => a + b, 0) / orta.length;
}
function fiyatOzetHTML(gruplar, seciliHam) {
  const aylar = fiyatDegisimleri(gruplar);
  const anahtarlar = Object.keys(aylar).sort();
  if (!anahtarlar.length) return "";
  const secili = seciliHam && seciliHam >= anahtarlar[0] && seciliHam <= anahtarlar[anahtarlar.length - 1] ? seciliHam : anahtarlar[anahtarlar.length - 1];
  const liste = aylar[secili] || [];
  const ort = ortalamaDegisim(liste);
  const artan = liste.filter((d) => d.yuzde > 0.5).sort((a, b) => b.yuzde - a.yuzde);
  const dusen = liste.filter((d) => d.yuzde < -0.5).sort((a, b) => a.yuzde - b.yuzde);
  const ayni = liste.length - artan.length - dusen.length;
  const yuzdeMetni = (y) => `${y > 0 ? "+" : y < 0 ? "−" : ""}%${Math.abs(y).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
  const son6 = [-5, -4, -3, -2, -1, 0].map((n) => ayKaydir(secili, n));
  const degerler = son6.map((k) => ortalamaDegisim(aylar[k]));
  const enBuyuk = Math.max(1, ...degerler.map((v) => Math.abs(v || 0)));
  const birim = (k) => (buyukBirim(k.birim));
  const satirlar = (dizi, artis) => {
    const max = Math.max(1, ...dizi.map((d) => Math.abs(d.yuzde)));
    return dizi.slice(0, 5).map((d) => `
      <button class="dagilim-satir fo-satir" data-action="fiyat-urun" data-ad="${htmlKacis(d.ad)}">
        <span class="ad">${htmlKacis(d.ad)}</span><span class="tutar ${artis ? "pahali" : "ucuz"}">${yuzdeMetni(d.yuzde)}</span>
        <span class="fo-alt">${tlFmt(d.onceki.birimFiyati)}₺ → ${tlFmt(d.sonraki.birimFiyati)}₺/${birim(d.sonraki)}${d.sonraki.marketAdi ? ` · ${htmlKacis(d.sonraki.marketAdi)}` : ""}</span>
        <span class="bar"><i class="${artis ? "artis" : ""}" style="width:${Math.max(3, (Math.abs(d.yuzde) / max) * 100).toFixed(1)}%"></i></span>
      </button>`).join("");
  };
  return `
    <div class="ozet-kart">
      <div class="ozet-ust">
        <button class="ozet-ok" data-action="fiyat-ay" data-ay="${ayKaydir(secili, -1)}" ${secili <= anahtarlar[0] ? "disabled" : ""} aria-label="Önceki ay">‹</button>
        <span class="ozet-ay">${ayAdi(secili)}</span>
        <button class="ozet-ok" data-action="fiyat-ay" data-ay="${ayKaydir(secili, 1)}" ${secili >= anahtarlar[anahtarlar.length - 1] ? "disabled" : ""} aria-label="Sonraki ay">›</button>
      </div>
      ${ort === null ? `<div class="ozet-alt" style="margin-top:10px;">Bu ay daha önce de aldığın bir ürün alınmamış, karşılaştırma yok.</div>` : `
      <div class="ozet-toplam ${ort > 0.5 ? "pahali" : ort < -0.5 ? "ucuz" : ""}">${yuzdeMetni(ort)}</div>
      <div class="ozet-alt">ortalama fiyat değişimi · ${liste.length} ürün: <span class="pahali">${artan.length} arttı</span>, <span class="ucuz">${dusen.length} düştü</span>${ayni ? `, ${ayni} aynı` : ""}</div>`}
      <div class="cubuk-grafik fo-grafik">
        ${son6.map((k, i) => {
          const v = degerler[i];
          const h = v === null ? 0 : (Math.abs(v) / enBuyuk) * 100;
          return `<button class="cubuk ${k === secili ? "secili" : ""} ${v > 0 ? "artis" : ""}" data-action="fiyat-ay" data-ay="${k}" title="${ayAdi(k)}: ${v === null ? "veri yok" : yuzdeMetni(v)}">
            <b>${v === null ? "" : Math.abs(v) < 0.5 ? "%0" : `${v > 0 ? "+" : "−"}%${Math.round(Math.abs(v))}`}</b><i style="height:${h.toFixed(1)}%"></i><span>${ayAdi(k, true)}</span></button>`;
        }).join("")}
      </div>
      ${artan.length ? `<div class="dagilim"><p class="dagilim-baslik">En çok artanlar</p>${satirlar(artan, true)}</div>` : ""}
      ${dusen.length ? `<div class="dagilim"><p class="dagilim-baslik">En çok düşenler</p>${satirlar(dusen, false)}</div>` : ""}
      <p class="fo-not">Her ürün, kendi bir önceki alışıyla karşılaştırılır (birim/kg fiyatı). Ürüne dokununca aşağıda geçmişi açılır.</p>
    </div>`;
}

/* ============ HARCAMA GRAFİKLERİ (Alışverişler sekmesi) ============ */
// Kısa tutar: 845 → "845₺", 3.509 → "3,5 bin", 10.116 → "10 bin"
function kisaTL(t) {
  const n = Number(t) || 0;
  if (n >= 1000) return `${(n / 1000).toLocaleString("tr-TR", { maximumFractionDigits: n >= 10000 ? 0 : 1 })} bin`;
  return `${Math.round(n)}₺`;
}
// Genel çizgi grafik. noktalar: [{ t: zaman(ms), v: değer, baslik: üzerine gelince görünen yazı }]
function cizgiGrafigiSVG(noktalarHam, { degerFmt = (v) => `${tlFmt(v)}₺`, eksenFmt = (t) => tarihKisa(t), baslik = "" } = {}) {
  const veri = noktalarHam.filter((n) => Number.isFinite(n.v)).sort((a, b) => a.t - b.t);
  if (veri.length < 2) return "";
  const W = 320, H = 132, sol = 8, sag = 8, ust = 18, alt = 22;
  const t0 = veri[0].t, t1 = veri[veri.length - 1].t;
  let vMin = Math.min(0, ...veri.map((n) => n.v)), vMax = Math.max(...veri.map((n) => n.v));
  if (vMax - vMin < 0.01) vMax = vMin + 1;
  const x = (t) => (t1 === t0 ? W / 2 : sol + ((t - t0) / (t1 - t0)) * (W - sol - sag));
  const y = (v) => ust + (1 - (v - vMin) / (vMax - vMin)) * (H - ust - alt);
  const pts = veri.map((n) => [x(n.t), y(n.v), n]);
  const yol = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const alan = `${yol} L${pts[pts.length - 1][0].toFixed(1)},${H - alt} L${pts[0][0].toFixed(1)},${H - alt} Z`;
  const enYuksek = pts.reduce((a, b) => (b[2].v > a[2].v ? b : a));
  const anchor = (px) => (px < 50 ? "start" : px > W - 50 ? "end" : "middle");
  return `
    <div class="grafik-kutu ml-grafik">
      ${baslik ? `<div class="grafik-baslik">${baslik}</div>` : ""}
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${htmlKacis(baslik || "Grafik")}">
        <path d="${alan}" fill="var(--ml-green, var(--green))" opacity="0.10"></path>
        <path d="${yol}" fill="none" stroke="var(--ml-green, var(--green))" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"></path>
        ${pts.map(([px, py, n]) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="var(--ml-card, var(--card))" stroke="var(--ml-green, var(--green))" stroke-width="2"><title>${htmlKacis(n.baslik || "")}</title></circle>`).join("")}
        <text x="${enYuksek[0].toFixed(1)}" y="${(enYuksek[1] - 7).toFixed(1)}" text-anchor="${anchor(enYuksek[0])}" font-size="10" font-weight="700" fill="currentColor">${degerFmt(enYuksek[2].v)}</text>
        <text x="${sol}" y="${H - 6}" font-size="9.5" fill="var(--ml-muted, var(--muted))">${eksenFmt(t0)}</text>
        <text x="${W - sag}" y="${H - 6}" font-size="9.5" fill="var(--ml-muted, var(--muted))" text-anchor="end">${eksenFmt(t1)}</text>
      </svg>
    </div>`;
}
// Seçili ayın alışverişleri: her gün ne kadar harcandı
function ayHarcamaGrafigiHTML(arsiv, ay) {
  const gunler = new Map();
  arsiv.forEach((a) => {
    if (ayAnahtari(a.tarih) !== ay) return;
    const d = new Date(a.tarih); const gun = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const v = gunler.get(gun) || { t: gun, v: 0, adlar: [] };
    v.v += a.urunler.reduce((s, u) => s + (u.satirToplami || 0), 0); v.adlar.push(a.isim);
    gunler.set(gun, v);
  });
  const noktalar = [...gunler.values()].map((g) => ({ ...g, baslik: `${new Date(g.t).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })} · ${tlFmt(g.v)}₺ · ${g.adlar.join(", ")}` }));
  if (noktalar.length < 2) return "";
  return cizgiGrafigiSVG(noktalar, { eksenFmt: (t) => new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "short" }), baslik: "Ay içindeki alışverişler (günlük tutar)" });
}
// Bir markete aylara göre harcama
function marketHarcamaHTML(arsiv, market) {
  const fm = aramaMetni(market);
  const aylar = {};
  let toplam = 0, adet = 0;
  arsiv.forEach((a) => {
    let t = 0;
    a.urunler.forEach((u) => { if (aramaMetni(urunMarketi(u, a)) === fm) t += u.satirToplami || 0; });
    if (t <= 0) return;
    const k = ayAnahtari(a.tarih);
    aylar[k] = (aylar[k] || 0) + t; toplam += t; adet += 1;
  });
  const anahtarlar = Object.keys(aylar).sort();
  if (!anahtarlar.length) return "";
  // Aradaki boş aylar da 0 olarak görünsün
  const tum = [];
  for (let k = anahtarlar[0]; k <= anahtarlar[anahtarlar.length - 1]; k = ayKaydir(k, 1)) tum.push(k);
  const noktalar = tum.map((k) => { const [y, m] = k.split("-").map(Number); return { t: new Date(y, m - 1, 15).getTime(), v: aylar[k] || 0, baslik: `${ayAdi(k)} · ${tlFmt(aylar[k] || 0)}₺` }; });
  return `
    <div class="market-harcama">
      <div class="mh-ust"><b>${htmlKacis(market)}</b><span>${adet} alışveriş · toplam ${tlFmt(toplam)}₺ · ortalama ${tlFmt(toplam / adet)}₺</span></div>
      ${noktalar.length >= 2
        ? cizgiGrafigiSVG(noktalar, { eksenFmt: (t) => ayAdi(ayAnahtari(t), true) + " " + String(new Date(t).getFullYear()).slice(2), baslik: "Aylara göre harcama" })
        : `<div class="mh-tek">Sadece ${ayAdi(anahtarlar[0])} ayında alışveriş var; grafik için en az iki ay gerekir.</div>`}
    </div>`;
}
// Bir alışverişte hangi ürüne ne kadar ödendi (yatay çubuklar)
function alisverisDagilimHTML(a) {
  const toplam = a.urunler.reduce((s, u) => s + (u.satirToplami || 0), 0);
  const kalemler = a.urunler.filter((u) => (u.satirToplami || 0) > 0).sort((x, y) => y.satirToplami - x.satirToplami);
  if (kalemler.length < 2 || toplam <= 0) return "";
  const ilk = kalemler.slice(0, 8), diger = kalemler.slice(8).reduce((s, u) => s + u.satirToplami, 0);
  const satirlar = ilk.map((u) => [u.ad, u.satirToplami]);
  if (diger > 0) satirlar.push([`Diğer ${kalemler.length - 8} ürün`, diger]);
  const max = Math.max(...satirlar.map(([, t]) => t));
  return `
    <div class="alisveris-dagilim">
      <p class="dagilim-baslik">Hangi ürüne ne kadar ödendi</p>
      ${satirlar.map(([ad, t]) => `
        <div class="dagilim-satir">
          <span class="ad">${htmlKacis(ad)}</span><span class="tutar">${tlFmt(t)}₺ <em>%${Math.round((t / toplam) * 100)}</em></span>
          <span class="bar"><i style="width:${Math.max(3, (t / max) * 100).toFixed(1)}%"></i></span>
        </div>`).join("")}
    </div>`;
}

/* ---- Kayıtlı veriyi onar: eksik/bozuk alanlar uygulamayı çökertmesin ---- */
const sayi = (x, varsayilan = 0) => { const n = Number(x); return Number.isFinite(n) ? n : varsayilan; };
const urunOnar = (u, i) => {
  if (!u || typeof u !== "object") return null;
  const birim = u.birim === "adet" ? "adet" : u.birim === "litre" ? "litre" : "gram";
  const fiyat = sayi(u.fiyat), miktar = sayi(u.miktar), kacTane = Math.max(0, Math.round(sayi(u.kacTane, 1)));
  const bf = (fiyat > 0 && miktar > 0) ? (fiyat / miktar) * birimBoleni(birim) : 0;
  return {
    ...u,
    id: sayi(u.id, Date.now() + i),
    ad: (typeof u.ad === "string" && u.ad.trim()) ? u.ad : "Ürün",
    birim, fiyat, miktar, kacTane,
    birimFiyati: sayi(u.birimFiyati, bf) || bf,
    satirToplami: sayi(u.satirToplami, fiyat * kacTane),
    baskasiAdet: Math.min(Math.max(0, sayi(u.baskasiAdet)), kacTane),
    kimIcin: typeof u.kimIcin === "string" ? u.kimIcin : "",
    marketAdi: typeof u.marketAdi === "string" ? u.marketAdi : "",
  };
};
const urunListesiOnar = (liste) => (Array.isArray(liste) ? liste : []).map(urunOnar).filter(Boolean);
const listeOnar = (liste) => urunListesiOnar(liste).map((u) => (u.birim === "gram" && yakitKaydiMi(u) ? litreyeCevir(u) : u));
const arsivOnar = (liste) => (Array.isArray(liste) ? liste : []).filter((a) => a && typeof a === "object").map((a, i) => {
  const t = new Date(a.tarih);
  return {
    ...a,
    id: sayi(a.id, Date.now() + i),
    isim: (typeof a.isim === "string" && a.isim.trim()) ? a.isim : "Alışveriş",
    tarih: isNaN(t) ? new Date().toISOString() : t.toISOString(),
    urunler: urunListesiOnar(a.urunler).map((u) => (u.birim === "gram" && yakitKaydiMi(u, a.kategori) ? litreyeCevir(u) : u)),
    kategori: (typeof a.kategori === "string" && a.kategori) ? a.kategori : "Market",
  };
});
const gecmisOnar = (liste) => (Array.isArray(liste) ? liste : []).filter((n) => typeof n === "string" && n.trim());
const kampanyaOnar = (liste) => (Array.isArray(liste) ? liste : []).filter((k) => k && typeof k === "object" && sayi(k.esik) > 0).map((k, i) => ({
  ...k,
  id: sayi(k.id, Date.now() + i),
  banka: typeof k.banka === "string" ? k.banka : "Kart",
  kanal: typeof k.kanal === "string" ? k.kanal : "NFC",
  kategori: (typeof k.kategori === "string" && k.kategori) ? k.kategori : "Tümü",
  esik: sayi(k.esik), puan: sayi(k.puan),
  tavan: sayi(k.tavan) > 0 ? sayi(k.tavan) : null,
}));
const kuralTipiOnar = (liste) => {
  const temiz = (Array.isArray(liste) ? liste : []).filter((kt) => kt && typeof kt === "object" && kt.id && typeof kt.ad === "string");
  return temiz.length > 0 ? temiz : null;
};

/* ---- Beklenmedik bir hata olursa boş ekran yerine sebebini göster ---- */
class HataSiniri extends React.Component {
  constructor(props) { super(props); this.state = { hata: null }; }
  static getDerivedStateFromError(hata) { return { hata }; }
  componentDidCatch(hata) { console.error(hata); }
  render() {
    if (!this.state.hata) return this.props.children;
    const mesaj = (this.state.hata && (this.state.hata.stack || this.state.hata.message)) || String(this.state.hata);
    return (
      <div style={{ maxWidth: 420, margin: "0 auto", padding: "32px 20px", fontFamily: "system-ui, sans-serif", color: "#16241C", background: "#F2F4F1", minHeight: "100vh" }}>
        <h1 style={{ fontSize: 17, fontWeight: 700 }}>Market Listem açılırken bir hata oluştu</h1>
        <p style={{ fontSize: 12, color: "#7C8A82" }}>Verilerin silinmedi. Aşağıdaki hata metnini kopyalayıp gönderirsen sorunu bulabiliriz.</p>
        <textarea readOnly value={mesaj} style={{ width: "100%", height: 140, fontSize: 10, fontFamily: "monospace", border: "none", borderRadius: 10, padding: 8, background: CARD, boxSizing: "border-box" }} />
        <button onClick={() => this.setState({ hata: null })} style={{ width: "100%", marginTop: 10, padding: 12, border: "none", borderRadius: 12, background: "#16241C", color: "#fff", fontWeight: 700 }}>↻ Tekrar dene</button>
      </div>
    );
  }
}

const UYGULAMA_SURUMU = "v36";
// Bir tanesinin (paket/adet) fiyatı
function tekAdetFiyati(u) {
  if (!u) return 0;
  const f = Number(u.fiyat);
  if (f > 0) return f;
  const t = Number(u.satirToplami), n = Number(u.kacTane);
  if (t > 0 && n > 0) return t / n;
  const bf = Number(u.birimFiyati), m = Number(u.miktar);
  return bf > 0 && m > 0 ? (bf * m) / birimBoleni(u.birim) : 0;
}
const tlYaz = (n) => (Number(n) || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Ürün satırının alt bilgisi:
//  gram → "1.754 g · 59,90₺/kg" (sadece kg fiyatı)
//  adet → "30 adet/koli · 4,83₺/adet · 1 koli 145,00₺" (kolide 1'den fazla adet varsa koli fiyatı da)
function urunAltBilgi(u) {
  const mFmt = (n) => (Number(n) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 });
  if (u.birim === "gram") return `${mFmt(u.miktar)} g · ${tlYaz(u.birimFiyati)}₺/kg`;
  if (u.birim === "litre") return `${litreFmt(u.miktar)} L · ${tlYaz(u.birimFiyati)}₺/L${u.km ? ` · ${mFmt(u.km)} km` : ""}`;
  const m = Number(u.miktar) || 0, koli = tekAdetFiyati(u);
  return `${mFmt(m)} adet/koli · ${tlYaz(u.birimFiyati)}₺/adet${m > 1 && koli > 0 ? ` · 1 koli ${tlYaz(koli)}₺` : ""}`;
}
// Sağdaki tutarın altında, açık pembe zeminde: birden fazla alındıysa "3 × 62,00₺"
function AdetCarpim({ u, zemin, renk }) {
  const n = Number(u.kacTane) || 0, f = tekAdetFiyati(u);
  if (!(n > 1 && f > 0)) return null;
  return (
    <span className="block text-[10px] whitespace-nowrap rounded-full" style={{ width: "fit-content", margin: "3px 0 0 auto", padding: "1px 7px", background: zemin, color: renk, fontWeight: 700, lineHeight: 1.5, textDecoration: "none" }}>
      {n} × {tlYaz(f)}₺
    </span>
  );
}

export default function MarketListem() {
  return (
    <HataSiniri>
      <MarketListemUygulama />
    </HataSiniri>
  );
}

function MarketListemUygulama() {
  const [ad, setAd] = useState("");
  const [marketAdi, setMarketAdi] = useState("");
  const [birim, setBirim] = useState("gram");
  const [fiyat, setFiyat] = useState("");
  const [miktar, setMiktar] = useState("");
  const [girisModu, setGirisModu] = useState("toplam"); // "toplam" | "birimFiyati" (gram: kg fiyatı, adet: adet fiyatı)
  const [kgFiyati, setKgFiyati] = useState("");
  const [kacTane, setKacTane] = useState(1);
  // Ürün ekleme penceresinde "başkası için" kaç tanesi ve kimin için
  const [formBaskasi, setFormBaskasi] = useState(0);
  const [formKm, setFormKm] = useState(""); // litre ile girilen yakıtta araç kilometresi
  const [formKimIcin, setFormKimIcin] = useState("");
  const [urunler, setUrunler] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [yuklendi, setYuklendi] = useState(false);
  const [urunGecmisi, setUrunGecmisi] = useState([]);
  const [oneriGoster, setOneriGoster] = useState(false);
  const [oneriVurgu, setOneriVurgu] = useState(-1); // klavyeyle işaretlenen öneri (-1: yok)
  // Öneri listesinde klavye: ↓/↑ gezinir, Enter ya da Tab seçer, Esc kapatır
  const oneriKlavye = (e, liste, acik, setAcik, sec) => {
    if (e.key === "Escape") { if (acik) { e.preventDefault(); setAcik(false); setOneriVurgu(-1); } return; }
    if (!acik || !liste.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOneriVurgu((v) => (e.key === "ArrowDown" ? (v + 1) % liste.length : v <= 0 ? liste.length - 1 : v - 1));
    } else if ((e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) && !e.nativeEvent.isComposing) {
      // Enter ya da Tab: işaretli öneriyi, işaretli yoksa en üstteki öneriyi seç
      e.preventDefault();
      const tab = e.key === "Tab";
      const el = e.currentTarget;
      sec(liste[oneriVurgu >= 0 && oneriVurgu < liste.length ? oneriVurgu : 0]);
      setOneriVurgu(-1);
      // Tab ile seçilince imleç bir sonraki kutuya geçer (Market/Mağaza adındaki gibi)
      if (tab) setTimeout(() => {
        if (!el || !el.isConnected) return;
        const kap = el.closest(".ml-panel, [role=dialog]") || el.closest("div.rounded-2xl, div.rounded-xl") || document.body;
        const kutular = [...kap.querySelectorAll("input, select, textarea, button")].filter((k) => !k.disabled && k.offsetParent !== null && k.tabIndex >= 0);
        const sonraki = kutular[kutular.indexOf(el) + 1];
        if (sonraki) sonraki.focus();
      }, 30);
    }
  };
  const [arama, setArama] = useState("");
  const sonSenkronUrunGecmisi = useRef("[]");
  const [tanilama, setTanilama] = useState("Başlatılıyor...");
  const [tanilamaAcik, setTanilamaAcik] = useState(false);
  const [yedekAcik, setYedekAcik] = useState(false);
  const [iceAktarMetni, setIceAktarMetni] = useState("");
  const [yedekMesaj, setYedekMesaj] = useState("");
  const [baskaListesiAcik, setBaskaListesiAcik] = useState(false);
  const [gecmisAlisverisler, setGecmisAlisverisler] = useState([]);
  const sonSenkronGecmisAlisverisler = useRef("[]");
  const [mod, setMod] = useState("liste");

  /* ---- Koyu tema (telefonun ayarını izler) ---- */
  const [koyu, setKoyu] = useState(() => { try { return window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { return false; } });
  useEffect(() => {
    let mq; try { mq = window.matchMedia("(prefers-color-scheme: dark)"); } catch (e) { return; }
    const d = (e) => setKoyu(e.matches);
    mq.addEventListener ? mq.addEventListener("change", d) : mq.addListener(d);
    return () => { mq.removeEventListener ? mq.removeEventListener("change", d) : mq.removeListener(d); };
  }, []);

  /* ---- Geçmiş alt sekmeleri, aylık özet, filtre ---- */
  const [gecmisSekme, setGecmisSekme] = useState("alisveris"); // "alisveris" | "fiyat" | "market"
  const [ozetAy, setOzetAy] = useState("");
  const [fiyatAy, setFiyatAy] = useState(""); // fiyat değişimi özetinde seçili ay
  const [gFiltre, setGFiltre] = useState({ market: "", kategori: "", ay: "" });
  const filtreAktif = !!(gFiltre.market || gFiltre.kategori || gFiltre.ay);

  /* ---- Ürün adları ekranı ---- */
  const [adArama, setAdArama] = useState("");
  const [adSecili, setAdSecili] = useState([]);
  const [adDuzenle, setAdDuzenle] = useState(null);
  const [adTur, setAdTur] = useState("urun"); // "urun" | "market"
  const [farkliAdlar, setFarkliAdlar] = useState([]);

  /* ---- Adlar ekranında elle eklenen market / mağaza adları ---- */
  const [marketAdlari, setMarketAdlari] = useState([]);
  const marketAdOkundu = useRef(false);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get("market-market-adlari", false); setMarketAdlari(marketAdlariOnar(JSON.parse((r && r.value) || "[]"))); } catch (e) { /* yok */ }
      marketAdOkundu.current = true;
    })();
  }, []);
  useEffect(() => {
    if (!marketAdOkundu.current) return;
    const t = setTimeout(() => { try { window.storage.set("market-market-adlari", JSON.stringify(marketAdlari), false); } catch (e) { /* önemli değil */ } }, 400);
    return () => clearTimeout(t);
  }, [marketAdlari]);

  /* ---- Borç defteri: ödenen kalemler { "arsivId:urunId": tarih } ---- */
  const [odenenler, setOdenenler] = useState({});
  const [borcAcik, setBorcAcik] = useState(null);
  const [borcOdenenGoster, setBorcOdenenGoster] = useState(false);
  const odenenOkundu = useRef(false);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get("market-odenenler", false); const v = JSON.parse((r && r.value) || "{}"); if (v && typeof v === "object" && !Array.isArray(v)) setOdenenler(v); } catch (e) { /* yok */ }
      odenenOkundu.current = true;
    })();
  }, []);
  useEffect(() => {
    if (!odenenOkundu.current) return;
    const t = setTimeout(() => { try { window.storage.set("market-odenenler", JSON.stringify(odenenler), false); } catch (e) { /* önemli değil */ } }, 400);
    return () => clearTimeout(t);
  }, [odenenler]);
  /* ---- Raf başı hesaplayıcı ---- */
  const HESAP_BOS = () => ({ ad: "", secenekler: [{ fiyat: "", miktar: "", birim: "g" }, { fiyat: "", miktar: "", birim: "g" }] });
  const [hesapAcik, setHesapAcik] = useState(false);
  const [hesap, setHesap] = useState(HESAP_BOS);
  const hesapSec = (i, alan, deger) => setHesap((h) => ({ ...h, secenekler: h.secenekler.map((x, j) => (j === i ? { ...x, [alan]: deger } : x)) }));

  /* ---- Favoriler ---- */
  const [favoriler, setFavoriler] = useState([]);
  const [favArama, setFavArama] = useState("");
  const [favSirala, setFavSirala] = useState("ad");
  const [favGrupla, setFavGrupla] = useState(false);
  const [favAcik, setFavAcik] = useState(null);
  const favOkundu = useRef(false);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get("market-favoriler", false); setFavoriler(favoriOnar(JSON.parse((r && r.value) || "[]"))); } catch (e) { /* yok */ }
      favOkundu.current = true;
    })();
  }, []);
  useEffect(() => {
    if (!favOkundu.current) return;
    const t = setTimeout(() => { try { window.storage.set("market-favoriler", JSON.stringify(favoriler), false); } catch (e) { /* önemli değil */ } }, 400);
    return () => clearTimeout(t);
  }, [favoriler]);
  const favMi = (ad) => { const k = favAnahtar(ad); return !!k && favoriler.some((f) => favAnahtar(f.ad) === k); };
  useEffect(() => {
    (async () => { try { const r = await window.storage.get("market-farkli-adlar", false); const v = JSON.parse((r && r.value) || "[]"); if (Array.isArray(v)) setFarkliAdlar(v); } catch (e) { /* yok */ } })();
  }, []);

  /* ---- Geri al ---- */
  const [geriAl, setGeriAl] = useState(null); // { mesaj, goruntu }
  const geriAlZaman = useRef(null);
  const geriAlGoster = (mesaj, goruntu) => {
    setGeriAl({ mesaj, goruntu });
    clearTimeout(geriAlZaman.current);
    geriAlZaman.current = setTimeout(() => setGeriAl(null), 6000);
  };

  /* ---- Yedek hatırlatması ---- */
  const [sonYedek, setSonYedek] = useState(null);   // ms; null = henüz okunmadı, 0 = hiç alınmamış
  const [yedekErtele, setYedekErtele] = useState(0);
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get("market-son-yedek", false); setSonYedek(Number(r && r.value) || 0); } catch (e) { setSonYedek(0); }
      try { const r = await window.storage.get("market-yedek-ertele", false); setYedekErtele(Number(r && r.value) || 0); } catch (e) { /* yok */ }
    })();
  }, []);
  const yedekAlindiIsaretle = () => {
    const t = Date.now(); setSonYedek(t);
    try { window.storage.set("market-son-yedek", String(t), false); } catch (e) { /* önemli değil */ }
  };
  const yedekHatirlatmayiErtele = () => {
    const t = Date.now() + 3 * 86400000; setYedekErtele(t);
    try { window.storage.set("market-yedek-ertele", String(t), false); } catch (e) { /* önemli değil */ }
  };

  /* ---- Ürün ekleme / düzenleme penceresi (alttan açılır) ve kısa bildirim ---- */
  useEffect(() => { setYedekAcik(mod === "yedek"); }, [mod]); // yedek paneli "Yedek" sekmesinde açık
  const [formAcik, setFormAcik] = useState(false);
  const [toast, setToast] = useState("");
  const toastZamanlayici = useRef(null);
  const toastGoster = (metin) => {
    setToast(metin);
    clearTimeout(toastZamanlayici.current);
    toastZamanlayici.current = setTimeout(() => setToast(""), 1800);
  };
  // Pencere açıkken arkadaki sayfa kaymasın
  useEffect(() => {
    document.body.style.overflow = formAcik ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [formAcik]);

  /* ---- Onay penceresi (Claude içinde tarayıcının confirm() kutusu çalışmadığı için uygulamanın kendi penceresi) ---- */
  const [onay, setOnay] = useState(null); // { baslik, mesaj, evet, hayir, onEvet }
  const onayIste = (o) => setOnay(o);
  const onayKapat = (evetMi) => {
    const o = onay;
    setOnay(null);
    if (evetMi && o && o.onEvet) o.onEvet();
  };
  useEffect(() => {
    if (!onay) return;
    const tus = (e) => { if (e.key === "Escape") setOnay(null); };
    document.addEventListener("keydown", tus);
    return () => document.removeEventListener("keydown", tus);
  }, [onay]);
  const urunAdiGoster = (ad) => <b style={{ color: koyu ? "#E6ECE8" : "#16241C" }}>“{ad && ad !== "Ürün" ? ad : "Bu ürün"}”</b>;

  /* ---- Yukarı çık butonu ----
     Uygulama Claude içinde bir çerçevede çalıştığı için sayfayı kaydıran öğe her zaman "window" olmayabilir.
     Bu yüzden kaydırma olaylarını yakalama (capture) aşamasında dinleyip gerçekten kaydırılan öğeyi buluyoruz. */
  const kokRef = useRef(null);
  const altBarRef = useRef(null);
  const kaydiriciRef = useRef(null);
  const [yukariGoster, setYukariGoster] = useState(false);
  const [altBarYuksekligi, setAltBarYuksekligi] = useState(0);
  const sayfaKaydiriciMi = (h) => !h || h === document || h === document.documentElement || h === document.body;
  const kaydirmaKonumu = (h) => sayfaKaydiriciMi(h)
    ? (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0)
    : (h.scrollTop || 0);
  useEffect(() => {
    const dinle = (e) => {
      const h = e.target;
      // Sadece sayfanın kendisini kaydıran öğeyi dikkate al; içteki küçük kaydırmalı kutular (öneri listesi vb.) sayılmaz.
      if (!sayfaKaydiriciMi(h) && !(h instanceof Element && kokRef.current && h.contains(kokRef.current))) return;
      kaydiriciRef.current = h;
      setYukariGoster(kaydirmaKonumu(h) > 300);
    };
    document.addEventListener("scroll", dinle, { capture: true, passive: true });
    window.addEventListener("scroll", dinle, { passive: true });
    return () => {
      document.removeEventListener("scroll", dinle, { capture: true });
      window.removeEventListener("scroll", dinle);
    };
  }, []);
  useEffect(() => { setYukariGoster(kaydirmaKonumu(kaydiriciRef.current) > 300); }, [mod]);
  // Alttaki toplam çubuğu görünüyorsa buton onun üstünde dursun: çubuğun yüksekliğini ölç.
  const altBarVar = true; // alttaki gezinme çubuğu her sekmede var
  useEffect(() => {
    const el = altBarRef.current;
    if (!altBarVar || !el) { setAltBarYuksekligi(0); return; }
    const olc = () => setAltBarYuksekligi(el.offsetHeight || 0);
    olc();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(olc) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [altBarVar]);
  const yukariCik = () => {
    const h = kaydiriciRef.current;
    try {
      if (sayfaKaydiriciMi(h)) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        document.documentElement.scrollTo?.({ top: 0, behavior: "smooth" });
        document.body.scrollTo?.({ top: 0, behavior: "smooth" });
      } else {
        h.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (e) {
      if (sayfaKaydiriciMi(h)) window.scrollTo(0, 0); else h.scrollTop = 0;
    }
  };
  const [kaydetPaneliAcik, setKaydetPaneliAcik] = useState(false);
  const [kaydetTarih, setKaydetTarih] = useState("");   // takvimden seçilen tarih (YYYY-MM-DD)
  const [kaydetMarket, setKaydetMarket] = useState(""); // alışveriş adının devamına eklenecek market/mağaza adı
  const [aktifKategori, setAktifKategori] = useState("Market");
  // "Kaydet" ile Geçmiş'e yazılmış ama listesi duran alışveriş: tekrar kaydedilince aynı kayıt güncellenir
  const [kayitliArsivId, setKayitliArsivId] = useState(null);
  const listeAyariOkundu = useRef(false);
  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get("market-liste-ayar", false);
        const v = JSON.parse((r && r.value) || "{}");
        if (v.kategori) setAktifKategori(v.kategori);
        if (v.kayitliId) setKayitliArsivId(v.kayitliId);
      } catch (e) { /* yok */ }
      listeAyariOkundu.current = true;
    })();
  }, []);
  useEffect(() => {
    if (!listeAyariOkundu.current) return;
    const t = setTimeout(() => { try { window.storage.set("market-liste-ayar", JSON.stringify({ kategori: aktifKategori, kayitliId: kayitliArsivId }), false); } catch (e) { /* önemli değil */ } }, 500);
    return () => clearTimeout(t);
  }, [aktifKategori, kayitliArsivId]);
  const [acikAlisveris, setAcikAlisveris] = useState(null);
  const [acikKarsilastirma, setAcikKarsilastirma] = useState(null);
  const [arsivSiralamaTuru, setArsivSiralamaTuru] = useState("tarih"); // "tarih" | "az"
  const [icerikSiralamaAZ, setIcerikSiralamaAZ] = useState({});
  // Kaydetme altyapısı (bkz. "KAYDETME" bölümü)
  const sonKaydedilen = useRef({});        // anahtar -> en son sunucuya yazılan / sunucudan okunan JSON
  const kayitKuyrugu = useRef({});         // anahtar -> { bekleyen, calisiyor, zamanlayici }
  const okunamayanlar = useRef(new Set()); // okunamayan anahtarlar: üzerine yazılmasın diye kaydedilmez
  const [okumaSorunu, setOkumaSorunu] = useState([]);
  const [kayitSorunu, setKayitSorunu] = useState(false);
  const [arsivIsimDuzenle, setArsivIsimDuzenle] = useState(null);
  const [arsivDraft, setArsivDraft] = useState(null);
  const [taramaAcik, setTaramaAcik] = useState(false);
  const [taramaHata, setTaramaHata] = useState("");
  const [taramaSonuclari, setTaramaSonuclari] = useState([]);
  const [kartKampanyalari, setKartKampanyalari] = useState([]);
  const sonSenkronKampanyalar = useRef("[]");
  const [kkBanka, setKkBanka] = useState("");
  const [kkKanal, setKkKanal] = useState("NFC");
  const [kkKategori, setKkKategori] = useState("Tümü");
  const [kkEsik, setKkEsik] = useState("");
  const [kkPuan, setKkPuan] = useState("");
  const [kkTavan, setKkTavan] = useState("");
  const [kkDuzenleId, setKkDuzenleId] = useState(null);
  const [kkHesapTutari, setKkHesapTutari] = useState("");
  const [kkKural, setKkKural] = useState("her_cekim"); // "gunluk_toplam" | "her_cekim" | "gunde_ilk"
  const [kuralTipleri, setKuralTipleri] = useState(VARSAYILAN_KURAL_TIPLERI);
  const sonSenkronKuralTipleri = useRef(JSON.stringify(VARSAYILAN_KURAL_TIPLERI));
  const [ktAcik, setKtAcik] = useState(false);
  const [ktAd, setKtAd] = useState("");
  const [ktYontem, setKtYontem] = useState("her_cekim");
  const [ktDuzenleId, setKtDuzenleId] = useState(null);

  /* ================= YÜKLEME ================= */
  // Teşhis kaydı: sadece son 80 satır tutulur (sınırsız büyüyüp ekranı yavaşlatmasın).
  const tanilamaEkle = (satir) => setTanilama((p) => {
    const satirlar = `${p}\n[${new Date().toLocaleTimeString("tr-TR")}] ${satir}`.split("\n");
    return satirlar.slice(-80).join("\n");
  });
  const DEPO_ANAHTARLARI = ["market-urunler", "market-urun-gecmisi", "market-gecmis-alisverisler", "market-kart-kampanyalari", "market-kural-tipleri"];
  const zamanAsimi = (soz, ms) => Promise.race([soz, new Promise((_, red) => setTimeout(() => red(new Error(`zaman aşımı (${ms / 1000} sn)`)), ms))]);
  const gecikme = (ms) => new Promise((r) => setTimeout(r, ms));
  const hataMetni = (e) => (e && (e.message || String(e))) || "bilinmeyen hata";

  // Kayıtlı verileri okur. ESKİDEN: 5 anahtar sırayla okunuyor, olmayan anahtarlar için bile 2 kez
  // beklenip tekrar deneniyordu (mobilde açılışın saniyelerce sürmesinin sebebi). ŞİMDİ: önce hangi
  // anahtarların var olduğu tek istekle öğreniliyor, sonra hepsi AYNI ANDA okunuyor.
  const verileriYukle = async (anahtarlar = DEPO_ANAHTARLARI) => {
    const t0 = Date.now();
    if (typeof window === "undefined" || !window.storage) {
      tanilamaEkle("window.storage yok — veriler bu ortamda saklanamıyor");
      setYuklendi(true);
      return;
    }
    // Anahtar listesi, okumalarla AYNI ANDA istenir ve sadece bir okuma hata verdiğinde kullanılır:
    // "hata verdi ama listede yok" → gerçekten kayıt yok, boşuna tekrar denemeye gerek yok.
    // (Liste ne derse desin her anahtar mutlaka okunmaya çalışılır; böylece liste eksik gelse bile veri kaybolmaz.)
    const listeSozu = (typeof window.storage.list === "function"
      ? zamanAsimi(Promise.resolve().then(() => window.storage.list("market-", false)), 10000)
      : Promise.resolve(null))
      .then((l) => (l && Array.isArray(l.keys) ? new Set(l.keys.map((k) => (typeof k === "string" ? k : k && k.key))) : null))
      .catch((e) => { tanilamaEkle(`anahtar listesi alınamadı: ${hataMetni(e)}`); return null; });
    const oku = async (anahtar) => {
      let sonHata = "";
      for (let deneme = 0; deneme < 3; deneme++) {
        try {
          const r = await zamanAsimi(Promise.resolve().then(() => window.storage.get(anahtar, false)), 10000);
          return r && r.value ? { anahtar, durum: "var", deger: r.value } : { anahtar, durum: "yok" };
        } catch (e) {
          sonHata = hataMetni(e);
          if (/not.?found|bulunamad|does not exist|no such|missing/i.test(sonHata)) return { anahtar, durum: "yok" };
          const mevcut = await listeSozu;
          if (mevcut && !mevcut.has(anahtar)) return { anahtar, durum: "yok" };
          if (deneme < 2) await gecikme(400 * (deneme + 1));
        }
      }
      const mevcut = await listeSozu;
      return { anahtar, durum: mevcut ? "hata" : "belirsiz", hata: sonHata };
    };
    const sonuclar = await Promise.all(anahtarlar.map(oku));
    // Yükleme bitmeden kullanıcı bir şey eklediyse kaybolmasın: kayıtlı veriyle birleştir.
    const birlestir = (onceki, yuklenen) => {
      if (!onceki.length) return yuklenen;
      const idler = new Set(onceki.map((x) => x.id));
      return [...onceki, ...yuklenen.filter((x) => !idler.has(x.id))];
    };
    const ayarla = {
      "market-urunler": (v) => { const x = listeOnar(v); setUrunler((p) => birlestir(p, x)); return x; },
      "market-urun-gecmisi": (v) => {
        const x = gecmisOnar(v);
        setUrunGecmisi((p) => {
          if (!p.length) return x;
          const kucuk = new Set(p.map((n) => n.toLocaleLowerCase("tr")));
          return [...p, ...x.filter((n) => !kucuk.has(n.toLocaleLowerCase("tr")))].slice(0, 200);
        });
        return x;
      },
      "market-gecmis-alisverisler": (v) => { const x = arsivOnar(v); setGecmisAlisverisler((p) => birlestir(p, x)); return x; },
      "market-kart-kampanyalari": (v) => { const x = kampanyaOnar(v); setKartKampanyalari((p) => birlestir(p, x)); return x; },
      "market-kural-tipleri": (v) => { const x = kuralTipiOnar(v); if (x) setKuralTipleri(x); return x; },
    };
    const sorunlu = [];
    sonuclar.forEach((r) => {
      if (r.durum === "var") {
        try {
          const x = ayarla[r.anahtar](JSON.parse(r.deger));
          sonKaydedilen.current[r.anahtar] = x ? JSON.stringify(x) : r.deger;
          okunamayanlar.current.delete(r.anahtar);
          tanilamaEkle(`${r.anahtar}: ${Array.isArray(x) ? x.length + " kayıt" : "okundu"}`);
        } catch (e) {
          // Bozuk JSON: üzerine yazmayalım, kullanıcı yedekten dönebilsin
          okunamayanlar.current.add(r.anahtar); sorunlu.push(r.anahtar);
          tanilamaEkle(`${r.anahtar}: JSON okunamadı (${hataMetni(e)}) — bu kısım korunuyor, kaydedilmeyecek`);
        }
      } else if (r.durum === "yok") {
        okunamayanlar.current.delete(r.anahtar);
        // Gerçekten kayıt yok: ilk değişiklik (yükleme sırasında eklenenler dahil) normal şekilde kaydedilir
        sonKaydedilen.current[r.anahtar] = "";
        tanilamaEkle(`${r.anahtar}: kayıt yok`);
      } else if (r.durum === "hata") {
        // Kayıt VAR ama okunamadı: boş listeyle üzerine yazıp veriyi silmemek için bu anahtar kaydedilmez
        okunamayanlar.current.add(r.anahtar); sorunlu.push(r.anahtar);
        tanilamaEkle(`${r.anahtar}: OKUNAMADI (${r.hata}) — üzerine yazılmasın diye kaydetme durduruldu`);
      } else {
        // Var mı yok mu bilinmiyor: ilk durumu temel kabul et (eski "ilk kaydetmeyi atla" davranışı)
        delete sonKaydedilen.current[r.anahtar];
        tanilamaEkle(`${r.anahtar}: okunamadı (${r.hata}), kayıt olmadığı varsayıldı`);
      }
    });
    setOkumaSorunu([...okunamayanlar.current]);
    tanilamaEkle(`yükleme bitti: ${((Date.now() - t0) / 1000).toFixed(1)} sn${sorunlu.length ? `, sorunlu: ${sorunlu.join(", ")}` : ""}`);
    setYuklendi(true);
  };

  useEffect(() => {
    setTanilama(`[${new Date().toLocaleTimeString("tr-TR")}] window.storage var mı: ${typeof window !== "undefined" && !!window.storage}`);
    verileriYukle();
  }, []);

  /* ================= KAYDETME ================= */
  // Sunucu tarafında ara sıra geçici hata olabiliyor ("Internal server error").
  // Bu yüzden kaydetme işlemini birkaç kez tekrar deniyoruz, hemen pes etmiyoruz.
  const guvenliKaydet = async (anahtar, deger, deneme = 0) => {
    try {
      return await zamanAsimi(Promise.resolve().then(() => window.storage.set(anahtar, deger, false)), 15000);
    } catch (e) {
      if (deneme < 3) {
        await gecikme(500 * (deneme + 1));
        return guvenliKaydet(anahtar, deger, deneme + 1);
      }
      throw e;
    }
  };
  const kuyruk = (anahtar) => {
    if (!kayitKuyrugu.current[anahtar]) kayitKuyrugu.current[anahtar] = { bekleyen: null, calisiyor: false, zamanlayici: null };
    return kayitKuyrugu.current[anahtar];
  };

  // Bir anahtar için aynı anda tek yazma yapılır; yazma sürerken gelen değişikliklerden sadece EN SONUNCUSU
  // sırada bekler. (Eskiden her harf/dokunuş ayrı bir kayıt isteği başlatıyordu: mobilde istek sınırına
  // takılıyor, tekrar denenen eski bir kayıt yenisinin üzerine yazıp veriyi geri alabiliyordu.)
  const kuyruguCalistir = async (anahtar) => {
    const k = kuyruk(anahtar);
    if (k.calisiyor || k.bekleyen === null) return;
    clearTimeout(k.zamanlayici);
    k.calisiyor = true;
    const json = k.bekleyen;
    k.bekleyen = null;
    let hataVar = false;
    try {
      const sonuc = await guvenliKaydet(anahtar, json);
      sonKaydedilen.current[anahtar] = json;
      setKayitSorunu(false);
      tanilamaEkle(`kaydedildi: ${anahtar} (${(json.length / 1024).toFixed(1)} KB), sonuç: ${sonuc ? "başarılı" : "null döndü"}`);
    } catch (e) {
      hataVar = true;
      if (k.bekleyen === null) k.bekleyen = json; // daha yeni bir değişiklik yoksa bunu tekrar dene
      setKayitSorunu(true);
      tanilamaEkle(`KAYDETME HATASI: ${anahtar}: ${hataMetni(e)} — 8 sn sonra tekrar denenecek`);
    } finally {
      k.calisiyor = false;
      if (k.bekleyen !== null) {
        if (hataVar) k.zamanlayici = setTimeout(() => kuyruguCalistir(anahtar), 8000);
        else kuyruguCalistir(anahtar);
      }
    }
  };

  const kaydetPlanla = (anahtar, deger) => {
    if (!yuklendi || okunamayanlar.current.has(anahtar)) return;
    const json = JSON.stringify(deger);
    // İlk durum (yüklemeden hemen sonra) temel kabul edilir; sunucudaki veri boş bir listeyle ezilmez.
    if (!(anahtar in sonKaydedilen.current)) { sonKaydedilen.current[anahtar] = json; return; }
    // Hiç kaydı olmayan bir anahtarın boş/varsayılan hali boşuna sunucuya yazılmasın
    if (sonKaydedilen.current[anahtar] === "" && (json === "[]" || json === JSON.stringify(VARSAYILAN_KURAL_TIPLERI))) {
      sonKaydedilen.current[anahtar] = json; return;
    }
    const k = kuyruk(anahtar);
    if (json === sonKaydedilen.current[anahtar] && k.bekleyen === null) return; // değişiklik yok
    k.bekleyen = json;
    clearTimeout(k.zamanlayici);
    k.zamanlayici = setTimeout(() => kuyruguCalistir(anahtar), 600); // yazmayı bitirmeni bekle
  };

  // Uygulama arka plana alınırken / kapatılırken bekleyen kayıtları hemen gönder
  useEffect(() => {
    const hemenKaydet = () => {
      if (document.visibilityState !== "hidden") return;
      Object.keys(kayitKuyrugu.current).forEach((a) => kuyruguCalistir(a));
    };
    document.addEventListener("visibilitychange", hemenKaydet);
    window.addEventListener("pagehide", hemenKaydet);
    return () => {
      document.removeEventListener("visibilitychange", hemenKaydet);
      window.removeEventListener("pagehide", hemenKaydet);
    };
  }, []);

  useEffect(() => { kaydetPlanla("market-urunler", urunler); }, [urunler, yuklendi]);
  useEffect(() => { kaydetPlanla("market-urun-gecmisi", urunGecmisi); }, [urunGecmisi, yuklendi]);
  useEffect(() => { kaydetPlanla("market-gecmis-alisverisler", gecmisAlisverisler); }, [gecmisAlisverisler, yuklendi]);
  useEffect(() => { kaydetPlanla("market-kart-kampanyalari", kartKampanyalari); }, [kartKampanyalari, yuklendi]);
  useEffect(() => { kaydetPlanla("market-kural-tipleri", kuralTipleri); }, [kuralTipleri, yuklendi]);

  const miktarNum = parseFloat(miktar.replace(",", "."));
  const kgFiyatiNum = parseFloat((kgFiyati || "").replace(",", "."));
  const girilenFiyatNum = parseFloat(fiyat.replace(",", "."));
  const kgModuAktif = olcuMu(birim) && girisModu === "birimFiyati";
  const adetToplamModuAktif = birim === "adet" && girisModu === "toplam";
  const fiyatNum = kgModuAktif
    ? (kgFiyatiNum > 0 && miktarNum > 0 ? (kgFiyatiNum * miktarNum) / birimBoleni(birim) : NaN)
    : adetToplamModuAktif
    ? (girilenFiyatNum > 0 ? girilenFiyatNum / Math.max(kacTane, 1) : NaN) // kaç tane 0 ise girilen tutar tek adedin fiyatıdır
    : girilenFiyatNum;
  const gecerli = fiyatNum > 0 && miktarNum > 0 && kacTane >= 0;

  const birimFiyati = fiyatNum > 0 && miktarNum > 0
    ? (fiyatNum / miktarNum) * birimBoleni(birim)
    : null;

  const satirToplami = gecerli ? fiyatNum * kacTane : null;

  const toplam = useMemo(
    () => urunler.reduce((acc, u) => acc + u.satirToplami, 0),
    [urunler]
  );
  const toplamAdet = useMemo(
    () => urunler.reduce((acc, u) => acc + u.kacTane, 0),
    [urunler]
  );
  const toplamBaskasi = useMemo(
    () => urunler.reduce((acc, u) => acc + u.fiyat * (u.baskasiAdet || 0), 0),
    [urunler]
  );
  const baskasiBirimSayisi = useMemo(
    () => urunler.reduce((acc, u) => acc + (u.baskasiAdet || 0), 0),
    [urunler]
  );

  const kkFormTemizle = () => {
    setKkBanka("");
    setKkKanal("NFC");
    setKkKategori("Tümü");
    setKkEsik("");
    setKkPuan("");
    setKkTavan("");
    setKkDuzenleId(null);
    setKkKural("her_cekim");
  };

  const kkKaydet = () => {
    const esikNum = parseFloat(kkEsik.replace(",", "."));
    const puanNum = parseFloat(kkPuan.replace(",", "."));
    const tavanNum = parseFloat((kkTavan || "").replace(",", ".")) || Infinity;
    if (!kkBanka.trim() || !(esikNum > 0) || !(puanNum > 0)) return;
    const kayit = { id: kkDuzenleId || Date.now(), banka: kkBanka.trim(), kanal: kkKanal, kategori: kkKategori || "Tümü", esik: esikNum, puan: puanNum, tavan: tavanNum === Infinity ? null : tavanNum, kural: kkKural };
    if (kkDuzenleId) {
      setKartKampanyalari((prev) => prev.map((k) => (k.id === kkDuzenleId ? kayit : k)));
    } else {
      setKartKampanyalari((prev) => [kayit, ...prev]);
    }
    kkFormTemizle();
  };

  const kkDuzenle = (k) => {
    setKkDuzenleId(k.id);
    setKkBanka(k.banka);
    setKkKanal(k.kanal);
    setKkKategori(k.kategori || "Tümü");
    setKkEsik(String(k.esik).replace(".", ","));
    setKkPuan(String(k.puan).replace(".", ","));
    setKkTavan(k.tavan ? String(k.tavan).replace(".", ",") : "");
    setKkKural(k.kural || "her_cekim");
  };

  const anlikGoruntu = () => ({ urunler, gecmisAlisverisler, kartKampanyalari, kuralTipleri, urunGecmisi });
  const geriAlUygula = () => {
    if (!geriAl) return;
    const g = geriAl.goruntu;
    setUrunler(g.urunler); setGecmisAlisverisler(g.gecmisAlisverisler); setKartKampanyalari(g.kartKampanyalari); setKuralTipleri(g.kuralTipleri);
    if (g.urunGecmisi) setUrunGecmisi(g.urunGecmisi);
    setArsivDraft(null);
    setGeriAl(null);
    toastGoster("↺ Geri alındı");
  };
  const kkSil = (id) => {
    const k = kartKampanyalari.find((x) => x.id === id);
    onayIste({
      baslik: "Kampanyayı sil",
      mesaj: <><b style={{ color: INK }}>{k ? `${k.banka} · ${k.kanal}` : "Bu kampanya"}</b> silinecek. Emin misiniz?</>,
      onEvet: () => {
        geriAlGoster("Kampanya silindi", anlikGoruntu());
        setKartKampanyalari((prev) => prev.filter((x) => x.id !== id));
        if (kkDuzenleId === id) kkFormTemizle();
      },
    });
  };

  const kuralTipiBul = (id) => kuralTipleri.find((kt) => kt.id === id) || { id, ad: "Bilinmeyen tip", yontem: "her_cekim" };

  const ktFormTemizle = () => {
    setKtAd("");
    setKtYontem("her_cekim");
    setKtDuzenleId(null);
  };

  const ktKaydet = () => {
    if (!ktAd.trim()) return;
    const kayit = { id: ktDuzenleId || `ozel_${Date.now()}`, ad: ktAd.trim(), yontem: ktYontem };
    if (ktDuzenleId) {
      setKuralTipleri((prev) => prev.map((kt) => (kt.id === ktDuzenleId ? kayit : kt)));
    } else {
      setKuralTipleri((prev) => [...prev, kayit]);
    }
    ktFormTemizle();
  };

  const ktDuzenle = (kt) => {
    setKtDuzenleId(kt.id);
    setKtAd(kt.ad);
    setKtYontem(kt.yontem);
  };

  const ktSil = (id) => {
    if (kuralTipleri.length <= 1) return;
    const kullaniliyorMu = kartKampanyalari.some((k) => k.kural === id);
    const kt = kuralTipleri.find((x) => x.id === id);
    onayIste({
      baslik: "Koşul tipini sil",
      mesaj: <><b style={{ color: INK }}>{kt ? kt.ad : "Bu koşul tipi"}</b> silinecek.{kullaniliyorMu ? " Bu koşul tipini kullanan kampanyalar var; o kampanyalar “Her Çekimde” yöntemine döner." : ""} Emin misiniz?</>,
      onEvet: () => {
        geriAlGoster("Koşul tipi silindi", anlikGoruntu());
        setKuralTipleri((prev) => prev.filter((x) => x.id !== id));
        if (ktDuzenleId === id) ktFormTemizle();
      },
    });
  };

  // Bu ayki gerçek alışverişler: kaydedilmiş geçmiş + (varsa) şu an açık olan liste "bugün" kabul edilir.
  const ayIslemleri = useMemo(() => {
    const simdi = new Date();
    const ayBasi = new Date(simdi.getFullYear(), simdi.getMonth(), 1);
    const islemler = [];
    gecmisAlisverisler.forEach((a) => {
      const t = new Date(a.tarih);
      if (t >= ayBasi) {
        islemler.push({ tarih: t, tutar: a.urunler.reduce((s, u) => s + u.satirToplami, 0), kategori: a.kategori || "Market" });
      }
    });
    if (urunler.length > 0) {
      islemler.push({ tarih: simdi, tutar: toplam, kategori: aktifKategori || "Market" });
    }
    return islemler.sort((a, b) => a.tarih - b.tarih);
  }, [gecmisAlisverisler, urunler, toplam, aktifKategori]);

  const hesaplaKampanyaPuani = (k, islemlerHam) => {
    const kKategori = k.kategori || "Tümü";
    const islemler = kKategori === "Tümü" ? islemlerHam : islemlerHam.filter((isl) => isl.kategori === kKategori);
    if (islemler.length === 0) return { kazanilan: 0, tavanaTakildi: false, detay: "bu ay bu kategoride alışveriş yok" };
    const yontem = kuralTipiBul(k.kural).yontem;
    let hamPuan = 0;
    if (yontem === "her_cekim") {
      islemler.forEach((isl) => {
        hamPuan += Math.floor(isl.tutar / k.esik) * k.puan;
      });
    } else {
      // günlere grupla
      const gunler = {};
      islemler.forEach((isl) => {
        const key = yerelGunAnahtari(isl.tarih);
        if (!gunler[key]) gunler[key] = [];
        gunler[key].push(isl);
      });
      if (yontem === "gunluk_toplam") {
        Object.values(gunler).forEach((gunIslemleri) => {
          const gunToplami = gunIslemleri.reduce((s, i) => s + i.tutar, 0);
          hamPuan += Math.floor(gunToplami / k.esik) * k.puan;
        });
      } else if (yontem === "gunde_ilk") {
        Object.values(gunler).forEach((gunIslemleri) => {
          const ilk = gunIslemleri.slice().sort((a, b) => a.tarih - b.tarih)[0];
          if (ilk.tutar >= k.esik) hamPuan += k.puan;
        });
      }
    }
    const kazanilan = k.tavan ? Math.min(hamPuan, k.tavan) : hamPuan;
    const tavanaTakildi = !!(k.tavan && hamPuan > k.tavan);
    return { kazanilan, tavanaTakildi };
  };

  const kkSonuclar = useMemo(() => {
    return kartKampanyalari
      .map((k) => ({ ...k, ...hesaplaKampanyaPuani(k, ayIslemleri) }))
      .sort((a, b) => b.kazanilan - a.kazanilan);
  }, [kartKampanyalari, ayIslemleri, kuralTipleri]);

  // Tek işlem simülatörü: "şu an X TL harcasam" hızlı deneme (mevcut kurallardan bağımsız, tek çekim varsayımıyla)
  const kkHesaplamaTutari = useMemo(() => {
    const manuel = parseFloat((kkHesapTutari || "").replace(",", "."));
    if (manuel > 0) return manuel;
    return toplam;
  }, [kkHesapTutari, toplam]);

  const kkSimulasyon = useMemo(() => {
    return kartKampanyalari
      .map((k) => {
        const yontem = kuralTipiBul(k.kural).yontem;
        let kazanilan;
        if (yontem === "gunde_ilk") {
          kazanilan = kkHesaplamaTutari >= k.esik ? k.puan : 0;
        } else {
          kazanilan = Math.floor(kkHesaplamaTutari / k.esik) * k.puan;
        }
        if (k.tavan) kazanilan = Math.min(kazanilan, k.tavan);
        return { ...k, kazanilan };
      })
      .sort((a, b) => b.kazanilan - a.kazanilan);
  }, [kartKampanyalari, kkHesaplamaTutari, kuralTipleri]);

  // Şu anki liste + tüm kaydedilmiş geçmiş alışverişlerdeki ürünleri tarayıp,
  // her ürün adı için en son (en güncel) fiyat/miktar/birim bilgisini tutar.
  const tumUrunKayitlari = useMemo(() => {
    const kayitlar = {};
    const listeler = [
      ...gecmisAlisverisler.map((a) => ({ tarih: a.tarih, urunler: a.urunler })),
      { tarih: new Date().toISOString(), urunler },
    ];
    listeler.forEach((liste) => {
      liste.urunler.forEach((u) => {
        if (!u.ad || u.ad === "Ürün") return;
        const key = (u.ad || "").trim().toLocaleLowerCase("tr");
        const mevcut = kayitlar[key];
        if (!mevcut || new Date(liste.tarih) >= new Date(mevcut.tarih)) {
          kayitlar[key] = { ad: u.ad, birim: u.birim, fiyat: u.fiyat, miktar: u.miktar, birimFiyati: u.birimFiyati, girisModu: u.girisModu, marketAdi: u.marketAdi || "", tarih: liste.tarih };
        }
      });
    });
    return kayitlar;
  }, [urunler, gecmisAlisverisler]);

  const tumMarketAdlari = useMemo(() => {
    const set = new Set(marketAdlari);
    urunler.forEach((u) => { if (u.marketAdi) set.add(u.marketAdi); });
    gecmisAlisverisler.forEach((a) => a.urunler.forEach((u) => { if (u.marketAdi) set.add(u.marketAdi); }));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "tr"));
  }, [urunler, gecmisAlisverisler, marketAdlari]);

  const gecmisKimIcinler = useMemo(() => {
    const m = new Map();
    [...urunler, ...gecmisAlisverisler.flatMap((a) => a.urunler || [])].forEach((u) => {
      const k = (u.kimIcin || "").trim();
      if (k && !m.has(k.toLocaleLowerCase("tr"))) m.set(k.toLocaleLowerCase("tr"), k);
    });
    return [...m.values()];
  }, [urunler, gecmisAlisverisler]);
  const tumKategoriler = useMemo(() => {
    const set = new Set(["Market", "Restoran", "Akaryakıt"]);
    gecmisAlisverisler.forEach((a) => { if (a.kategori) set.add(a.kategori); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "tr"));
  }, [gecmisAlisverisler]);

  const oneriler = useMemo(() => {
    const q = ad.trim().toLocaleLowerCase("tr");
    if (!q) return [];
    const isimSeti = new Map();
    Object.values(tumUrunKayitlari).forEach((k) => isimSeti.set(k.ad.toLocaleLowerCase("tr"), k.ad));
    urunGecmisi.forEach((n) => { if (!isimSeti.has(n.toLocaleLowerCase("tr"))) isimSeti.set(n.toLocaleLowerCase("tr"), n); });
    return Array.from(isimSeti.values())
      .filter((n) => aramaEslesir(n, q) && aramaMetni(n) !== aramaMetni(q))
      .sort((a, b) => aramaPuani(a, q) - aramaPuani(b, q) || a.localeCompare(b, "tr"))
      .slice(0, 6);
  }, [ad, tumUrunKayitlari, urunGecmisi]);

  // Geçmiş'teki düzenleme kutusu için öneriler (yeni ürün formundakiyle aynı arama)
  const [arsivOneriAcik, setArsivOneriAcik] = useState(false);
  const arsivOneriler = useMemo(() => {
    const q = ((arsivDraft && arsivDraft.ad) || "").trim();
    if (!q) return [];
    const isimSeti = new Map();
    Object.values(tumUrunKayitlari).forEach((k) => isimSeti.set(k.ad.toLocaleLowerCase("tr"), k.ad));
    urunGecmisi.forEach((n) => { if (!isimSeti.has(n.toLocaleLowerCase("tr"))) isimSeti.set(n.toLocaleLowerCase("tr"), n); });
    return Array.from(isimSeti.values())
      .filter((n) => aramaEslesir(n, q) && aramaMetni(n) !== aramaMetni(q))
      .sort((a, b) => aramaPuani(a, q) - aramaPuani(b, q) || a.localeCompare(b, "tr"))
      .slice(0, 6);
  }, [arsivDraft && arsivDraft.ad, tumUrunKayitlari, urunGecmisi]);
  // Yeni eklenen üründe son fiyat/miktar/giriş şekli de dolar; var olan üründe sadece ad değişir (ödenen fiyat korunur)
  const arsivOneriSec = (isim) => {
    setArsivDraft((p) => {
      if (!p) return p;
      const yeni = { ...p, ad: isim };
      if (p.urunId === null) {
        const kayit = tumUrunKayitlari[isim.trim().toLocaleLowerCase("tr")];
        if (kayit) {
          const al = kayittanFiyatAlanlari(kayit, kacTaneOku(p.kacTane));
          Object.assign(yeni, { birim: kayit.birim, girisModu: al.girisModu, fiyat: al.fiyatMetni, kgFiyati: al.kgFiyatMetni, miktar: sayiMetni(kayit.miktar) });
        }
      }
      return yeni;
    });
    setArsivOneriAcik(false);
  };
  const arsivAdAlani = (autoFocus) => (
    <div className="relative mb-1.5">
      <input
        autoFocus={autoFocus}
        value={arsivDraft.ad}
        onChange={(e) => { setArsivDraft((p) => ({ ...p, ad: e.target.value })); setArsivOneriAcik(true); setOneriVurgu(-1); }}
        onKeyDown={(e) => oneriKlavye(e, arsivOneriler, arsivOneriAcik, setArsivOneriAcik, arsivOneriSec)}
        onFocus={() => { setArsivOneriAcik(true); setOneriVurgu(-1); }}
        onBlur={() => setTimeout(() => setArsivOneriAcik(false), 150)}
        placeholder="Ürün adı"
        autoComplete="off"
        className="w-full text-[14px] px-2 py-1.5 rounded-lg outline-none"
        style={{ background: CARD, color: INK, fontWeight: 700 }}
      />
      {arsivOneriAcik && arsivOneriler.length > 0 && (
        <div className="absolute left-0 right-0 mt-1 rounded-xl overflow-hidden z-10" style={{ background: CARD, boxShadow: "0 8px 20px -6px rgba(22,36,28,0.3)", border: `1px solid ${LINE}` }}>
          {arsivOneriler.map((n, i) => {
            const kayit = tumUrunKayitlari[n.trim().toLocaleLowerCase("tr")];
            return (
              <button
                key={n}
                onMouseDown={(e) => { e.preventDefault(); arsivOneriSec(n); }}
                onTouchStart={(e) => { e.preventDefault(); arsivOneriSec(n); }}
                aria-selected={i === oneriVurgu}
                className="w-full flex items-center justify-between text-left px-3 py-2 text-[13px]"
                style={{ color: i === oneriVurgu ? SEC_YESIL_YAZI : INK, background: i === oneriVurgu ? SEC_YESIL : "transparent", borderBottom: `1px solid ${LINE}` }}
              >
                <span>{n}</span>
                {kayit && <span className="text-[10px] shrink-0 ml-2" style={{ color: MUTED }}>{paraFmt(kayit.fiyat)}₺ / {miktarYaz(kayit.miktar, kayit.birim)}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // Gram/Adet ya da fiyat seçimi değişince yazılmış tutar silinmez; aynı rakam yeni seçimin fiyat kutusunda kalır.
  // Gram ↔ Adet geçişinde giriş şekli de korunur.
  const fiyatSeciminiDegistir = (yeniBirim, yeniMod) => {
    const eskiKg = olcuMu(birim) && girisModu === "birimFiyati";
    const tutar = eskiKg ? kgFiyati : fiyat;
    const yeniKg = olcuMu(yeniBirim) && yeniMod === "birimFiyati";
    setBirim(yeniBirim); setGirisModu(yeniMod);
    if (yeniKg) setKgFiyati(tutar); else { setFiyat(tutar); setKgFiyati(""); }
  };
  const arsivSecimDegistir = (p, yeniBirim, yeniMod) => {
    const eskiKg = olcuMu(p.birim) && (p.girisModu || "toplam") === "birimFiyati";
    const tutar = eskiKg ? (p.kgFiyati || "") : (p.fiyat || "");
    const yeniKg = olcuMu(yeniBirim) && yeniMod === "birimFiyati";
    return yeniKg ? { ...p, birim: yeniBirim, girisModu: yeniMod, kgFiyati: tutar } : { ...p, birim: yeniBirim, girisModu: yeniMod, fiyat: tutar, kgFiyati: "" };
  };

  const oneriSec = (isim) => {
    setAd(isim);
    const kayit = tumUrunKayitlari[isim.trim().toLocaleLowerCase("tr")];
    if (kayit) {
      const alanlar = kayittanFiyatAlanlari(kayit, kacTane);
      setBirim(kayit.birim);
      setGirisModu(alanlar.girisModu);
      setFiyat(alanlar.fiyatMetni);
      setKgFiyati(alanlar.kgFiyatMetni);
      setMiktar(sayiMetni(kayit.miktar));
    }
    setOneriGoster(false);
  };

  const gosterilecekUrunler = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr");
    if (!q) return urunler;
    return urunler.filter((u) => aramaEslesir(u.ad, q) || aramaEslesir(u.marketAdi, q));
  }, [urunler, arama]);

  const baskasiArttir = (id) =>
    setUrunler((prev) =>
      prev.map((u) =>
        u.id === id ? { ...u, baskasiAdet: ((u.baskasiAdet || 0) + 1) % (u.kacTane + 1) } : u
      )
    );

  const kimIcinGuncelle = (id, deger) =>
    setUrunler((prev) => prev.map((u) => (u.id === id ? { ...u, kimIcin: deger } : u)));

  const bugununAdi = () => new Date().toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });

  // Listedeki ürünlerin hepsinde aynı market yazıyorsa onu öner.
  const listeninMarketi = () => {
    const set = new Set(urunler.map((u) => (u.marketAdi || "").trim()).filter(Boolean));
    return set.size === 1 ? [...set][0] : "";
  };

  const kayitliArsiv = kayitliArsivId ? gecmisAlisverisler.find((a) => a.id === kayitliArsivId) || null : null;
  const kaydetPaneliniAc = () => {
    setKaydetTarih(kayitliArsiv ? yerelGunAnahtari(kayitliArsiv.tarih) : yerelGunAnahtari(new Date()));
    setKaydetMarket(kayitliArsiv ? arsivMarketi(kayitliArsiv) : listeninMarketi());
    setKaydetPaneliAcik(true);
  };

  const alisverisiKaydet = (yeniListe = true) => {
    if (urunler.length === 0) return;
    const market = (kaydetMarket || "").trim();
    const isim = kayitIsmiOlustur(kaydetTarih, market);
    // Kayıt tarihi takvimden seçilen gün olur. Bugünse şu anki saat, geçmiş bir günse öğlen 12:00 kullanılır
    // (fiyat karşılaştırması, sıralama ve kart puanı hesapları bu tarihe göre yapılır).
    const secilen = takvimdenTarih(kaydetTarih);
    const simdi = new Date();
    const tarih = (!secilen || yerelGunAnahtari(secilen) === yerelGunAnahtari(simdi))
      ? simdi
      : new Date(secilen.getFullYear(), secilen.getMonth(), secilen.getDate(), 12, 0, 0);
    // Market adı girilmemiş ürünlere alışverişin market adını yaz (fiyat karşılaştırmasında görünsün).
    const kaydedilecek = urunler.map((u) => {
      const { sepette, ...temiz } = u; // "sepete attım" işareti sadece alışveriş sırasında anlamlı
      return (market && !(temiz.marketAdi || "").trim()) ? { ...temiz, marketAdi: market } : temiz;
    });
    const onceki = kayitliArsiv;
    if (onceki) {
      // Bu liste daha önce "Kaydet" ile kaydedildi: yeni kayıt açmak yerine aynı kaydı güncelle
      const ayniGun = yerelGunAnahtari(onceki.tarih) === yerelGunAnahtari(tarih);
      setGecmisAlisverisler((prev) => prev.map((a) => (a.id === onceki.id ? { ...a, isim, tarih: ayniGun ? a.tarih : tarih.toISOString(), urunler: kaydedilecek, kategori: aktifKategori || "Market" } : a)));
    } else {
      const yeniId = Date.now();
      setGecmisAlisverisler((prev) => [{ id: yeniId, isim, tarih: tarih.toISOString(), urunler: kaydedilecek, kategori: aktifKategori || "Market" }, ...prev]);
      setKayitliArsivId(yeniId);
    }
    setKaydetPaneliAcik(false);
    if (yeniListe) {
      setUrunler([]);
      setKaydetTarih("");
      setKaydetMarket("");
      formuTemizle();
      setAktifKategori("Market");
      setKayitliArsivId(null);
      toastGoster(onceki ? `✓ “${isim}” güncellendi, yeni liste hazır` : `✓ “${isim}” kaydedildi, yeni liste hazır`);
    } else {
      toastGoster(onceki ? `✓ “${isim}” güncellendi` : `✓ “${isim}” Geçmiş'e kaydedildi`);
    }
  };
  // Kategori düğmeleri (ekleme penceresinde ve kaydetme panelinde aynı)
  const kategoriDugmeleri = (kaydir) => {
    const liste = tumKategoriler.includes(aktifKategori || "Market") ? tumKategoriler : [...tumKategoriler, aktifKategori];
    return (
      <div className={`flex gap-1.5 mt-1 ${kaydir ? "overflow-x-auto pb-0.5" : "flex-wrap"}`} style={kaydir ? { scrollbarWidth: "none" } : undefined}>
        {liste.map((k) => {
          const sec = (aktifKategori || "Market") === k;
          return (
            <button
              key={k}
              onClick={() => setAktifKategori(k)}
              className="flex-none px-3 py-1.5 rounded-full text-[11.5px] whitespace-nowrap"
              style={{ background: sec ? SEC_YESIL : CARD, color: sec ? SEC_YESIL_YAZI : INK, border: `1px solid ${sec ? "rgba(31,122,92,0.35)" : LINE}`, fontWeight: 650 }}
            >
              {k}
            </button>
          );
        })}
      </div>
    );
  };

  const alisverisiSil = (id) => {
    const a = gecmisAlisverisler.find((x) => x.id === id);
    onayIste({
      baslik: "Alışverişi sil",
      mesaj: <><b style={{ color: INK }}>{a ? a.isim : "Bu alışveriş"}</b> ve içindeki {a ? a.urunler.length : 0} ürün tamamen silinecek. Emin misiniz?</>,
      onEvet: () => { geriAlGoster(`“${a ? a.isim : "Alışveriş"}” silindi`, anlikGoruntu()); setGecmisAlisverisler((prev) => prev.filter((x) => x.id !== id)); },
    });
  };

  const arsivIsimGuncelle = (arsivId, yeniIsim) => {
    const isim = yeniIsim.trim();
    if (!isim) return;
    setGecmisAlisverisler((prev) => prev.map((a) => (a.id === arsivId ? { ...a, isim } : a)));
  };

  const arsivKategoriGuncelle = (arsivId, yeniKategori) => {
    setGecmisAlisverisler((prev) => prev.map((a) => (a.id === arsivId ? { ...a, kategori: yeniKategori } : a)));
  };

  const arsivUrunSil = (arsivId, urunId) => {
    const a0 = gecmisAlisverisler.find((a) => a.id === arsivId);
    const u0 = a0 && a0.urunler.find((u) => u.id === urunId);
    onayIste({
      baslik: "Ürünü sil",
      mesaj: <>{urunAdiGoster(u0 && u0.ad)} <b style={{ color: INK }}>{a0 ? a0.isim : ""}</b> alışverişinden silinecek. Bu ürünü silmek istediğinize emin misiniz?</>,
      onEvet: () => {
        geriAlGoster(`“${u0 ? u0.ad : "Ürün"}” silindi`, anlikGoruntu());
        setGecmisAlisverisler((prev) =>
          prev.map((a) => (a.id === arsivId ? { ...a, urunler: a.urunler.filter((u) => u.id !== urunId) } : a))
        );
        setArsivDraft((d) => (d && d.arsivId === arsivId && d.urunId === urunId ? null : d));
      },
    });
  };

  const arsivDuzenlemeyeBasla = (arsivId, u) => {
    setArsivDraft({
      arsivId,
      urunId: u.id,
      ad: u.ad === "Ürün" ? "" : (u.ad || ""),
      birim: u.birim,
      ...(() => { const al = kayittanFiyatAlanlari(u, u.kacTane); return { fiyat: al.fiyatMetni, kgFiyati: al.kgFiyatMetni, girisModu: al.girisModu }; })(),
      miktar: sayiMetni(u.miktar),
      kacTane: u.kacTane,
      baskasiAdet: u.baskasiAdet || 0,
      kimIcin: u.kimIcin || "",
    });
  };

  const kayittanDuzenlemeyeGit = (kay) => {
    const trip = gecmisAlisverisler.find((a) => a.id === kay.arsivId);
    const urun = trip && trip.urunler.find((u) => u.id === kay.urunId);
    if (!trip || !urun) return;
    setAcikKarsilastirma(null);
    setGecmisSekme("alisveris"); // düzenleme kutusu kayıtlı alışverişler sekmesinde açılır
    if (!arsivFiltreUyar(trip, gFiltre)) setGFiltre({ market: "", kategori: "", ay: "" });
    setAcikAlisveris(trip.id);
    arsivDuzenlemeyeBasla(trip.id, urun);
    setTimeout(() => {
      document.getElementById(`arsiv-kayit-${trip.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  // Seçili adları tek ada çevir (tüm geçmişte, listede ve önerilerde)
  const adUygula = (keys, yeniAdHam) => {
    const yeniAd = (yeniAdHam || "").trim();
    if (!yeniAd) { toastGoster("Önce bir ad seç ya da yaz"); return; }
    const g = anlikGoruntu();
    if (adTur === "market") {
      const r = marketleriDegistir({ arsiv: gecmisAlisverisler, urunler }, keys, yeniAd);
      setGecmisAlisverisler(r.arsiv); setUrunler(r.urunler);
      { // elle eklenen market adları da yeni ada geçer
        const ks = new Set(keys);
        setMarketAdlari((prev) => (prev.some((m) => ks.has(m.trim().toLocaleLowerCase("tr"))) ? marketAdlariOnar([...prev.filter((m) => !ks.has(m.trim().toLocaleLowerCase("tr"))), yeniAd]) : prev));
      }
      const set = new Set(keys);
      setAdSecili((x) => x.filter((k) => !set.has(k)));
      setAdDuzenle(null);
      if (set.has((gFiltre.market || "").toLocaleLowerCase("tr"))) setGFiltre((f) => ({ ...f, market: "" }));
      geriAlGoster(keys.length > 1 ? `${keys.length} market “${yeniAd}” olarak birleştirildi (${r.sayi} değişiklik)` : `Market adı “${yeniAd}” olarak düzeltildi (${r.sayi} değişiklik)`, g);
      return;
    }
    const r = adlariDegistir({ arsiv: gecmisAlisverisler, urunler, urunGecmisi }, keys, yeniAd);
    setGecmisAlisverisler(r.arsiv); setUrunler(r.urunler); setUrunGecmisi(r.urunGecmisi);
    // Birleştirilen adlar favorideyse favori de yeni ada geçer
    setFavoriler((prev) => {
      const set = new Set(keys.map(favAnahtar));
      let hedef = null, vardi = false;
      prev.forEach((f) => { if (set.has(favAnahtar(f.ad))) { vardi = true; if (!hedef && f.hedef) hedef = f.hedef; } });
      if (!vardi) return prev;
      return [...prev.filter((f) => !set.has(favAnahtar(f.ad)) && favAnahtar(f.ad) !== favAnahtar(yeniAd)), { ad: yeniAd, hedef, eklenme: new Date().toISOString() }];
    });
    const set = new Set(keys);
    setAdSecili((x) => x.filter((k) => !set.has(k)));
    setAdDuzenle(null);
    geriAlGoster(keys.length > 1 ? `${keys.length} ad “${yeniAd}” olarak birleştirildi (${r.sayi} kayıt)` : `Ad “${yeniAd}” olarak düzeltildi (${r.sayi} kayıt)`, g);
  };
  /* ---- Favoriler: işlemler ---- */
  const favToggle = (adHam) => {
    const ad = String(adHam || "").trim();
    if (!ad || ad === "Ürün") { toastGoster("Önce ürün adını yaz"); return; }
    const k = favAnahtar(ad);
    if (favMi(ad)) { setFavoriler((p) => p.filter((f) => favAnahtar(f.ad) !== k)); toastGoster(`☆ ${ad} favorilerden çıkarıldı`); }
    else { setFavoriler((p) => (p.some((f) => favAnahtar(f.ad) === k) ? p : [...p, { ad, hedef: null, eklenme: new Date().toISOString() }])); toastGoster(`★ ${ad} favorilere eklendi`); }
  };
  const favListeyeEkle = (key) => {
    const fav = favoriler.find((f) => favAnahtar(f.ad) === key);
    if (!fav) return;
    if (urunler.some((u) => favAnahtar(u.ad) === key)) { toastGoster("Bu ürün zaten listede"); return; }
    const kay = favGecmisiHesapla(fav.ad, gecmisAlisverisler), son = kay[kay.length - 1];
    if (!son) return;
    setUrunler((prev) => [{ id: Date.now(), ad: son.ad, birim: son.birim, fiyat: son.fiyat, miktar: son.miktar, kacTane: 1, birimFiyati: son.birimFiyati, satirToplami: son.fiyat, girisModu: son.girisModu || "toplam", baskasiAdet: 0, kimIcin: "", marketAdi: son.marketAdi || "" }, ...prev]);
    toastGoster(`✓ ${son.ad} listeye eklendi (${paraFmt(son.fiyat)}₺)`);
  };
  const favHedefYaz = (key, deger) => {
    setFavoriler((p) => p.map((f) => (favAnahtar(f.ad) === key ? { ...f, hedef: deger > 0 ? deger : null } : f)));
    toastGoster(deger > 0 ? `🎯 Hedef fiyat ${paraFmt(deger)}₺ kaydedildi` : "Hedef fiyat kaldırıldı");
  };
  const favTikla = (e) => {
    const t = e.target.closest && e.target.closest("[data-action]");
    if (!t || t.disabled) return;
    const a = t.dataset.action;
    if (a === "fav-toggle") favToggle(t.dataset.ad);
    else if (a === "fav-ac") setFavAcik((x) => (x === t.dataset.key ? null : t.dataset.key));
    else if (a === "fav-sirala") setFavSirala(t.dataset.tur);
    else if (a === "fav-grupla") setFavGrupla((x) => !x);
    else if (a === "fav-listeye") favListeyeEkle(t.dataset.key);
    else if (a === "fav-hedef-kaydet" || a === "fav-hedef-sil") {
      const key = t.dataset.key;
      if (a === "fav-hedef-sil") { favHedefYaz(key, 0); return; }
      const inp = [...e.currentTarget.querySelectorAll("[data-fav-hedef]")].find((x) => x.dataset.favHedef === key);
      const deger = parseFloat(String(inp ? inp.value : "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
      if (!(deger > 0)) { toastGoster("Geçerli bir hedef fiyat yaz"); return; }
      favHedefYaz(key, deger);
    } else if (a === "fav-kayit") {
      setMod("gecmis");
      kayittanDuzenlemeyeGit({ arsivId: Number(t.dataset.arsiv), urunId: Number(t.dataset.urun) });
    }
  };
  const favTus = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.dataset && e.target.dataset.favHedef) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const btn = [...e.currentTarget.querySelectorAll('[data-action="fav-hedef-kaydet"]')].find((b) => b.dataset.key === e.target.dataset.favHedef);
      if (btn) btn.click();
    } else if (e.target.getAttribute && e.target.getAttribute("role") === "button") { e.preventDefault(); e.target.click(); }
  };
  const favYildiz = (ad, boyut = 15) => {
    if (!ad || ad === "Ürün") return null;
    const dolu = favMi(ad);
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => { e.stopPropagation(); favToggle(ad); }}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); favToggle(ad); } }}
        aria-label={dolu ? "Favorilerden çıkar" : "Favoriye ekle"}
        title={dolu ? "Favorilerden çıkar" : "Favoriye ekle"}
        className="inline-flex items-center justify-center shrink-0 cursor-pointer align-middle"
        style={{ width: 22, height: 22, color: dolu ? FAV_SARI : MUTED, opacity: dolu ? 1 : 0.55 }}
      >
        <Star size={boyut} fill={dolu ? "currentColor" : "none"} strokeWidth={2} />
      </span>
    );
  };

  /* ---- Borç defteri / Yakıt: işlemler ---- */
  const metniPaylas = async (metin, baslik) => {
    try { if (navigator.share) { await navigator.share({ text: metin, title: baslik }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(metin); toastGoster("📋 Özet panoya kopyalandı"); } catch (e) { /* yok */ }
    try { window.open("https://wa.me/?text=" + encodeURIComponent(metin), "_blank"); } catch (e) { /* yok */ }
  };
  const borcTikla = (e) => {
    const t = e.target.closest && e.target.closest("[data-action]");
    if (!t) return;
    const a = t.dataset.action;
    if (a === "borc-ac") setBorcAcik((x) => (x === t.dataset.key ? null : t.dataset.key));
    else if (a === "borc-odenen-goster") setBorcOdenenGoster((x) => !x);
    else if (a === "borc-odendi") {
      const k = t.dataset.anahtar, isaretli = t.checked;
      setOdenenler((p) => { const y = { ...p }; if (isaretli) y[k] = new Date().toISOString(); else delete y[k]; return y; });
    } else if (a === "borc-tumu") {
      const k = borcVerisi(gecmisAlisverisler, odenenler).find((x) => x.key === t.dataset.key);
      if (!k) return;
      const simdi = new Date().toISOString();
      setOdenenler((p) => { const y = { ...p }; k.kalemler.forEach((x) => { if (!x.odendi) y[x.anahtar] = simdi; }); return y; });
      toastGoster(`✓ ${k.ad}: ${paraFmt(k.acik)}₺ ödendi olarak işaretlendi`);
    } else if (a === "borc-gonder") {
      const k = borcVerisi(gecmisAlisverisler, odenenler).find((x) => x.key === t.dataset.key);
      if (k) metniPaylas(borcMetni(k), `${k.ad} için aldıklarım`);
    }
  };
  const yakitKmKaydet = (el) => {
    if (!el || !el.dataset || el.dataset.yakitKm === undefined) return;
    const [aid, uid] = el.dataset.yakitKm.split(":").map(Number);
    const km = kmOku(el.value);
    const onceki = (() => { const a = gecmisAlisverisler.find((x) => x.id === aid); const u = a && a.urunler.find((x) => x.id === uid); return u ? Number(u.km) || 0 : 0; })();
    if (km === onceki) return;
    setGecmisAlisverisler((prev) => prev.map((a) => (a.id !== aid ? a : { ...a, urunler: a.urunler.map((u) => { if (u.id !== uid) return u; const y = { ...u }; if (km) y.km = km; else delete y.km; return y; }) })));
    if (km) toastGoster(`✓ ${tamSayiFmt(km)} km kaydedildi`);
  };
  const hesapGecmisiHesapla = () => {
    const ad = (hesap.ad || "").trim();
    if (!ad) return null;
    const kayit = urunFiyatGruplari[ad.toLocaleLowerCase("tr")];
    if (!kayit || !kayit.length) return null;
    const son = kayit[kayit.length - 1];
    const ayni = kayit.filter((k) => k.birim === son.birim);
    return { ad: son.ad, son, enUcuz: ayni.reduce((a, b) => (b.birimFiyati < a.birimFiyati ? b : a)) };
  };

  /* ---- Yedekleri birleştir ---- */
  const yedekBirlestirDosyaRef = useRef(null);
  const yedekBirlestir = (metinHam) => {
    if (!yuklendi) { setYedekMesaj("Uygulama henüz açılıyor, birkaç saniye sonra tekrar dene."); return; }
    try {
      const temiz = String(metinHam || "").trim().replace(/^\uFEFF/, "").replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
      const obj = JSON.parse(temiz);
      if (!Array.isArray(obj.urunler)) throw new Error("'urunler' listesi bulunamadı — geçerli bir yedek değil");
      const g = anlikGoruntu();
      const r = yedekleriBirlestir(
        { arsiv: gecmisAlisverisler, urunler, urunGecmisi, kartKampanyalari, kuralTipleri, favoriler, marketAdlari, odenenler },
        { arsiv: arsivOnar([...(Array.isArray(obj.gecmisAlisverisler) ? obj.gecmisAlisverisler : []), ...(Array.isArray(obj.arsiv) ? obj.arsiv : [])]), urunler: listeOnar(obj.urunler), urunGecmisi: gecmisOnar(obj.urunGecmisi || []), kartKampanyalari: kampanyaOnar(obj.kartKampanyalari || []), kuralTipleri: kuralTipiOnar(obj.kuralTipleri || []) || [], favoriler: favoriOnar(obj.favoriler || []), marketAdlari: marketAdlariOnar(obj.marketAdlari || []), odenenler: obj.odenenler && typeof obj.odenenler === "object" && !Array.isArray(obj.odenenler) ? obj.odenenler : {} }
      );
      setGecmisAlisverisler(r.arsiv); setUrunler(r.urunler); setUrunGecmisi(r.urunGecmisi); setKartKampanyalari(r.kartKampanyalari);
      if (r.kuralTipleri.length) setKuralTipleri(r.kuralTipleri);
      setFavoriler(r.favoriler); setMarketAdlari(r.marketAdlari); setOdenenler(r.odenenler);
      const m = birlestirmeMesaji(r.say);
      setYedekMesaj(m + " Yanlışlık olduysa “Geri al”a dokun.");
      geriAlGoster(m, g);
      setIceAktarMetni("");
    } catch (e) {
      setYedekMesaj(`Birleştirilemedi: ${e.message}`);
    }
  };
  const yedekBirlestirDosyadan = (e) => {
    const dosya = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!dosya) return;
    const okuyucu = new FileReader();
    okuyucu.onload = () => yedekBirlestir(String(okuyucu.result || ""));
    okuyucu.onerror = () => setYedekMesaj("Dosya okunamadı.");
    okuyucu.readAsText(dosya);
  };

  const adEkleListesi = () => (adTur === "market" ? marketIstatistik(gecmisAlisverisler, urunler, marketAdlari) : urunAdiIstatistik(gecmisAlisverisler, urunler, urunGecmisi));
  const adlarTikla = (e) => {
    const t = e.target.closest && e.target.closest("[data-action]");
    if (!t) return;
    const eylem = t.dataset.action;
    if (eylem === "ad-birlestir") {
      const kutu = t.closest(".ad-grup");
      const sec = kutu && kutu.querySelector("input[type=radio]:checked");
      const yeni = !sec ? "" : sec.value === "__ozel" ? ((kutu.querySelector(".ad-ozel") || {}).value || "") : sec.value;
      adUygula(JSON.parse(t.dataset.keys || "[]"), yeni);
    } else if (eylem === "ad-farkli") {
      const yeniListe = [...farkliAdlar, (adTur === "market" ? "m:" : "") + adGrupImzasi(JSON.parse(t.dataset.keys || "[]"))];
      setFarkliAdlar(yeniListe);
      try { window.storage.set("market-farkli-adlar", JSON.stringify(yeniListe), false); } catch (err) { /* önemli değil */ }
      toastGoster("Tamam, bu adlar bir daha önerilmeyecek");
    } else if (eylem === "ad-sec") {
      const k = t.dataset.key;
      setAdSecili((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
    } else if (eylem === "ad-secim-temizle") setAdSecili([]);
    else if (eylem === "ad-tur") { setAdTur(t.dataset.tur); setAdSecili([]); setAdDuzenle(null); setAdArama(""); }
    else if (eylem === "ad-ekle-oneri") { const k = t.closest(".ad-ekle"); adEkleOneriSec(k && k.querySelector(".ad-ekle-input"), t.dataset.ad); }
    else if (eylem === "ad-ekle") {
      const kutu = t.closest(".ad-ekle"), inp = kutu && kutu.querySelector(".ad-ekle-input");
      const ad = (inp ? inp.value : "").trim().replace(/\s+/g, " ");
      if (!ad) { toastGoster("Önce eklenecek adı yaz"); if (inp) inp.focus(); return; }
      const k = ad.toLocaleLowerCase("tr");
      const market = adTur === "market";
      const mevcut = market ? marketIstatistik(gecmisAlisverisler, urunler, marketAdlari) : urunAdiIstatistik(gecmisAlisverisler, urunler, urunGecmisi);
      const ayni = mevcut.find((v) => v.key === k);
      if (ayni) { toastGoster(`“${ayni.ad}” zaten listede var`); return; }
      if (market) setMarketAdlari((p) => marketAdlariOnar([...p, ad]));
      else setUrunGecmisi((p) => [ad, ...p]);
      if (inp) inp.value = "";
      setAdArama("");
      toastGoster(`✓ “${ad}” ${market ? "market adlarına" : "ürün adlarına"} eklendi`);
      setTimeout(() => { const i = document.querySelector(".ad-ekle-input"); if (i) i.focus(); }, 30);
    }
    else if (eylem === "ad-sil") {
      const k = t.dataset.key;
      if (adTur === "market") setMarketAdlari((p) => p.filter((m) => m.trim().toLocaleLowerCase("tr") !== k));
      else setUrunGecmisi((p) => p.filter((n) => n.trim().toLocaleLowerCase("tr") !== k));
      setAdSecili((x) => x.filter((y) => y !== k));
      toastGoster("Ad silindi");
    }
    else if (eylem === "ad-duzenle-ac") setAdDuzenle(t.dataset.key);
    else if (eylem === "ad-duzenle-iptal") setAdDuzenle(null);
    else if (eylem === "ad-duzenle-kaydet") {
      const yeni = ((t.closest(".ad-satir") || document).querySelector(".ad-yeni") || {}).value || "";
      const eski = t.dataset.key, hedef = yeni.trim().toLocaleLowerCase("tr");
      adUygula(hedef && hedef !== eski ? [eski, hedef] : [eski], yeni); // yeni ad başka bir kayıtlı adla aynıysa ikisi birleşir
    }
  };
  useEffect(() => {
    if (!adDuzenle) return;
    const i = document.querySelector(".ad-yeni");
    if (i) { i.focus(); i.select(); }
  }, [adDuzenle]);

  const tekrarAl = (a) => {
    if (!a || !a.urunler.length) return;
    geriAlGoster(`${a.urunler.length} ürün listeye eklendi`, anlikGoruntu());
    const simdi = Date.now();
    setUrunler((prev) => [...a.urunler.map((u, i) => ({ ...u, id: simdi + i, baskasiAdet: 0, kimIcin: "", sepette: false })), ...prev]);
  };
  const sepetToggle = (id) => {
    setUrunler((prev) => {
      const yeni = prev.map((u) => (u.id === id ? { ...u, sepette: !u.sepette } : u));
      if (yeni.length && yeni.every((u) => u.sepette)) setTimeout(() => toastGoster("🎉 Listedeki her şey sepette"), 0);
      return yeni;
    });
  };
  const excelAktar = async () => {
    const liste = mod === "gecmis" && filtreAktif ? gecmisAlisverisler.filter((a) => arsivFiltreUyar(a, gFiltre)) : gecmisAlisverisler;
    if (!liste.length) { toastGoster("Aktarılacak alışveriş yok"); return; }
    const metin = excelCSV(liste);
    const dosyaAdi = `market-listem-alisverisler-${yerelGunAnahtari(new Date())}.csv`;
    try {
      const dosya = new File([metin], dosyaAdi, { type: "text/csv" });
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [dosya] })) {
        await navigator.share({ files: [dosya], title: "Market Listem — alışverişler" });
        toastGoster("✓ Excel dosyası hazır");
        return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try {
      const url = URL.createObjectURL(new Blob([metin], { type: "text/csv;charset=utf-8" }));
      const el = document.createElement("a");
      el.href = url; el.download = dosyaAdi;
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toastGoster(`✓ ${liste.length} alışveriş Excel dosyasına aktarıldı`);
    } catch (e) { toastGoster("Bu ekranda dosya oluşturulamadı"); }
  };

  const arsivYeniUrunBaslat = (arsivId) => {
    setArsivDraft({
      arsivId,
      urunId: null,
      ad: "",
      birim: "gram",
      fiyat: "",
      miktar: "",
      kacTane: 1,
      baskasiAdet: 0,
      kimIcin: "",
      girisModu: "toplam",
      kgFiyati: "",
    });
  };

  const arsivDraftIptal = () => setArsivDraft(null);

  const hesaplaArsivDraftFiyat = (d) => {
    if (!d) return NaN;
    const girisModu = d.girisModu || "toplam";
    const kacTaneNum = Math.max(kacTaneOku(d.kacTane), 1);
    const miktarNum = parseFloat(String(d.miktar).replace(",", "."));
    if (olcuMu(d.birim) && girisModu === "birimFiyati") {
      const kgFiyatiNum = parseFloat(String(d.kgFiyati || "").replace(",", "."));
      return kgFiyatiNum > 0 && miktarNum > 0 ? (kgFiyatiNum * miktarNum) / birimBoleni(d.birim) : NaN;
    }
    if (d.birim === "adet" && girisModu === "toplam") {
      const girilenNum = parseFloat(String(d.fiyat).replace(",", "."));
      return girilenNum > 0 ? girilenNum / kacTaneNum : NaN;
    }
    return parseFloat(String(d.fiyat).replace(",", "."));
  };

  const arsivDraftKaydet = () => {
    if (!arsivDraft) return;
    const fiyatNum = hesaplaArsivDraftFiyat(arsivDraft);
    const miktarNum = parseFloat(String(arsivDraft.miktar).replace(",", "."));
    const kacTaneNum = kacTaneOku(arsivDraft.kacTane);
    const baskasiAdetNum = Math.min(Number(arsivDraft.baskasiAdet) || 0, kacTaneNum);
    if (!(fiyatNum > 0) || !(miktarNum > 0)) return;
    const isim = arsivDraft.ad.trim() || "Ürün";
    const yeniMi = arsivDraft.urunId === null || arsivDraft.urunId === undefined;
    setGecmisAlisverisler((prev) =>
      prev.map((a) => {
        if (a.id !== arsivDraft.arsivId) return a;
        if (yeniMi) {
          const yeniUrun = {
            id: Date.now(),
            ad: isim,
            birim: arsivDraft.birim,
            fiyat: fiyatNum,
            miktar: miktarNum,
            kacTane: kacTaneNum,
            birimFiyati: hesaplaBirimFiyati(fiyatNum, miktarNum, arsivDraft.birim),
            satirToplami: fiyatNum * kacTaneNum,
            girisModu: arsivDraft.girisModu || "toplam",
            baskasiAdet: baskasiAdetNum,
            kimIcin: baskasiAdetNum > 0 ? (arsivDraft.kimIcin || "").trim() : "",
            marketAdi: "",
          };
          return { ...a, urunler: [...a.urunler, yeniUrun] };
        }
        return {
          ...a,
          urunler: a.urunler.map((u) =>
            u.id === arsivDraft.urunId
              ? {
                  ...u,
                  ad: isim,
                  birim: arsivDraft.birim,
                  fiyat: fiyatNum,
                  miktar: miktarNum,
                  kacTane: kacTaneNum,
                  birimFiyati: hesaplaBirimFiyati(fiyatNum, miktarNum, arsivDraft.birim),
                  satirToplami: fiyatNum * kacTaneNum,
                  girisModu: arsivDraft.girisModu || "toplam",
                  baskasiAdet: baskasiAdetNum,
                  kimIcin: baskasiAdetNum > 0 ? (arsivDraft.kimIcin || "").trim() : "",
                }
              : u
          ),
        };
      })
    );
    if (isim !== "Ürün") gecmiseEkle(isim);
    setArsivDraft(null);
  };

  const renderArsivFiyatAlanlari = () => {
    if (!arsivDraft) return null;
    const girisModu = arsivDraft.girisModu || "toplam";
    const kgModu = olcuMu(arsivDraft.birim) && girisModu === "birimFiyati";
    const adetToplamModu = arsivDraft.birim === "adet" && girisModu === "toplam";
    const hesaplananFiyat = hesaplaArsivDraftFiyat(arsivDraft);
    return (
      <>
        <div className="ml-segment kucuk mb-1">
          {["gram", "litre", "adet"].map((b) => (
            <button
              key={b}
              onClick={() => setArsivDraft((p) => arsivSecimDegistir(p, b, p.girisModu || "toplam"))}
              className={arsivDraft.birim === b ? "aktif" : ""}
            >
              {b === "gram" ? "Gram ile" : b === "litre" ? "Litre ile" : "Adet ile"}
            </button>
          ))}
        </div>
        <div className="ml-segment fiyat kucuk mb-1.5">
          {[
            { k: "toplam", l: arsivDraft.birim === "adet" ? "Hepsine ödediğim toplamı biliyorum" : "Toplam fiyatı biliyorum" },
            { k: "birimFiyati", l: arsivDraft.birim === "gram" ? "Kg fiyatını biliyorum" : arsivDraft.birim === "litre" ? "Litre fiyatını biliyorum" : "Bir paketin fiyatını biliyorum" },
          ].map((m) => (
            <button
              key={m.k}
              onClick={() => setArsivDraft((p) => arsivSecimDegistir(p, p.birim, m.k))}
              className={girisModu === m.k ? "aktif" : ""}
            >
              {m.l}
            </button>
          ))}
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: "1.25fr 1fr 0.8fr" }}>
          <div className="flex flex-col min-w-0">
            <label className="text-[8.5px] mb-0.5 pl-0.5 truncate" style={{ color: MUTED, fontWeight: 700, letterSpacing: "0.02em" }}>
              {kgModu ? (arsivDraft.birim === "litre" ? "LİTRE FİYATI (₺/L)" : "KG FİYATI (₺/kg)") : adetToplamModu ? "HEPSİNE ÖDEDİĞİN (₺)" : arsivDraft.birim === "adet" ? "BİR PAKETİN FİYATI (₺)" : "FİYAT (₺)"}
            </label>
            {kgModu ? (
              <input
                value={arsivDraft.kgFiyati || ""}
                onChange={(e) => setArsivDraft((p) => ({ ...p, kgFiyati: e.target.value }))}
                placeholder="0,00"
                inputMode="decimal"
                className="w-full text-[12px] rounded-lg px-2 py-1.5 outline-none"
                style={{ background: CARD, color: INK, fontWeight: 700, fontFamily: "inherit" }}
              />
            ) : (
              <input
                value={arsivDraft.fiyat}
                onChange={(e) => setArsivDraft((p) => ({ ...p, fiyat: e.target.value }))}
                placeholder="0,00"
                inputMode="decimal"
                className="w-full text-[12px] rounded-lg px-2 py-1.5 outline-none"
                style={{ background: CARD, color: INK, fontWeight: 700, fontFamily: "inherit" }}
              />
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <label className="text-[8.5px] mb-0.5 pl-0.5 truncate" style={{ color: MUTED, fontWeight: 700, letterSpacing: "0.02em" }}>
              {arsivDraft.birim === "gram" ? "GRAMAJ (g)" : arsivDraft.birim === "litre" ? "LİTRE (L)" : "KOLİDEKİ ADET"}
            </label>
            <input
              value={arsivDraft.miktar}
              onChange={(e) => setArsivDraft((p) => ({ ...p, miktar: e.target.value }))}
              placeholder={arsivDraft.birim === "gram" ? "0" : arsivDraft.birim === "litre" ? "25,55" : "1"}
              inputMode="decimal"
              className="w-full text-[12px] rounded-lg px-2 py-1.5 outline-none"
              style={{ background: CARD, color: INK, fontWeight: 700, fontFamily: "inherit" }}
            />
          </div>
          <div className="flex flex-col min-w-0">
            <label className="text-[8.5px] mb-0.5 pl-0.5 truncate" style={{ color: MUTED, fontWeight: 700, letterSpacing: "0.02em" }}>KAÇ TANE</label>
            <input
              value={arsivDraft.kacTane}
              onChange={(e) => setArsivDraft((p) => ({ ...p, kacTane: e.target.value.replace(/[^0-9]/g, "") }))}
              placeholder="1"
              inputMode="numeric"
              className="w-full text-[12px] rounded-lg px-2 py-1.5 outline-none"
              style={{ background: CARD, color: INK, fontWeight: 700, fontFamily: "inherit" }}
            />
          </div>
        </div>
        {(() => {
          // İlk kayıt ekranındaki hesap satırlarının aynısı
          const miktarN = parseFloat(String(arsivDraft.miktar ?? "").replace(",", "."));
          const kacTaneN = kacTaneOku(arsivDraft.kacTane);
          const gecerliD = hesaplananFiyat > 0 && miktarN > 0;
          const bf = gecerliD ? hesaplaBirimFiyati(hesaplananFiyat, miktarN, arsivDraft.birim) : null;
          const satirT = gecerliD ? hesaplananFiyat * kacTaneN : null;
          return (
            <div className="mt-2">
              {(kgModu || adetToplamModu) && (
                <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 mb-1.5" style={{ background: CARD }}>
                  <span className="text-[10.5px]" style={{ color: GREEN, fontWeight: 600 }}>{kgModu ? "Hesaplanan toplam fiyat" : "Hesaplanan paket fiyatı"}{!kgModu && kacTaneN > 1 && (
                    <span className="block text-[9px]" style={{ color: MUTED, fontWeight: 500 }}>{paraFmt(hesaplananFiyat * kacTaneN)}₺, {kacTaneN} pakete bölündü</span>
                  )}</span>
                  <span className="text-[12px]" style={{ fontWeight: 700, color: hesaplananFiyat > 0 ? GREEN : MUTED, fontFamily: "inherit" }}>
                    {hesaplananFiyat > 0 ? (kgModu ? `${paraFmt(hesaplananFiyat)}₺` : `${paraFmt(hesaplananFiyat)}₺ / paket`) : "—"}
                  </span>
                </div>
              )}
              <div className="rounded-lg px-2.5 py-1.5" style={{ background: CARD }}>
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px]" style={{ color: GREEN, fontWeight: 600 }}>{arsivDraft.birim === "gram" ? "Kilogram fiyatı" : arsivDraft.birim === "litre" ? "Litre fiyatı" : "Birim (tane) fiyatı"}</span>
                  <span className="text-[12px]" style={{ fontWeight: 700, color: bf ? GREEN : MUTED, fontFamily: "inherit" }}>
                    {bf ? `${paraFmt(bf)}₺ / ${buyukBirim(arsivDraft.birim)}` : "—"}
                  </span>
                </div>
                {kacTaneN >= 1 && satirT > 0 && (
                  <div className="flex items-center justify-between mt-1 pt-1" style={{ borderTop: `1px dashed ${GREEN}33` }}>
                    <span className="text-[10.5px]" style={{ color: GREEN, fontWeight: 600 }}>{kacTaneN} tane toplamı</span>
                    <span className="text-[12px]" style={{ fontWeight: 700, color: GREEN, fontFamily: "inherit" }}>{paraFmt(satirT)}₺</span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </>
    );
  };

  const TR_AYLAR = {
    "ocak": 0, "şubat": 1, "subat": 1, "mart": 2, "nisan": 3, "mayıs": 4, "mayis": 4,
    "haziran": 5, "temmuz": 6, "ağustos": 7, "agustos": 7, "eylül": 8, "eylul": 8,
    "ekim": 9, "kasım": 10, "kasim": 10, "aralık": 11, "aralik": 11,
  };

  const isimdenTarihCikar = (isim) => {
    if (!isim) return null;
    const m = isim.match(/(\d{1,2})\s+([a-zçğıöşü]+)\s+(\d{4})/i);
    if (!m) return null;
    const gun = parseInt(m[1], 10);
    const ay = TR_AYLAR[m[2].toLocaleLowerCase("tr")];
    const yil = parseInt(m[3], 10);
    if (ay === undefined || !gun || !yil) return null;
    return new Date(yil, ay, gun);
  };

  const gecmisAlisverislerSirali = useMemo(() => {
    if (arsivSiralamaTuru === "az") {
      return [...gecmisAlisverisler].sort((a, b) => a.isim.localeCompare(b.isim, "tr"));
    }
    return [...gecmisAlisverisler].sort((a, b) => {
      const da = isimdenTarihCikar(a.isim) || new Date(a.tarih);
      const db = isimdenTarihCikar(b.isim) || new Date(b.tarih);
      return db - da;
    });
  }, [gecmisAlisverisler, arsivSiralamaTuru]);

  const urunFiyatGruplari = useMemo(() => {
    const gruplar = {};
    // tarihe göre eski -> yeni sırala ki karşılaştırma yönü doğru olsun
    const siraliAlisverisler = [...gecmisAlisverisler].sort((a, b) => new Date(a.tarih) - new Date(b.tarih));
    siraliAlisverisler.forEach((a) => {
      a.urunler.forEach((u) => {
        if (!u.birimFiyati) return;
        const key = (u.ad || "").trim().toLocaleLowerCase("tr");
        if (!gruplar[key]) gruplar[key] = [];
        gruplar[key].push({ ad: u.ad, tarih: a.tarih, alisverisIsim: a.isim, marketAdi: urunMarketi(u, a), birimFiyati: u.birimFiyati, birim: u.birim, arsivId: a.id, urunId: u.id });
      });
    });
    return gruplar;
  }, [gecmisAlisverisler]);

  const sikListe = useMemo(() => sikAlinanlar(gecmisAlisverisler, urunler), [gecmisAlisverisler, urunler]);

  const fiyatKarsilastirma = useMemo(() => {
    const sonuc = [];
    Object.values(urunFiyatGruplari).forEach((kayitlar) => {
      if (kayitlar.length < 2) return;
      const onceki = kayitlar[kayitlar.length - 2];
      const sonraki = kayitlar[kayitlar.length - 1];
      if (onceki.birim !== sonraki.birim) return;
      const fark = sonraki.birimFiyati - onceki.birimFiyati;
      const yuzde = onceki.birimFiyati > 0 ? (fark / onceki.birimFiyati) * 100 : 0;
      sonuc.push({ ad: sonraki.ad, birim: sonraki.birim, onceki, sonraki, fark, yuzde, tumKayitlar: kayitlar });
    });
    sonuc.sort((a, b) => Math.abs(b.yuzde) - Math.abs(a.yuzde));
    return sonuc;
  }, [urunFiyatGruplari]);

  const [karsilastirmaArama, setKarsilastirmaArama] = useState("");

  const karsilastirmaAramaSonucu = useMemo(() => {
    const q = karsilastirmaArama.trim().toLocaleLowerCase("tr");
    if (!q) return [];
    return Object.entries(urunFiyatGruplari)
      .filter(([key, kayitlar]) => aramaEslesir(key, q) || aramaEslesir(kayitlar[kayitlar.length - 1].ad, q))
      .map(([, kayitlar]) => ({
        ad: kayitlar[kayitlar.length - 1].ad,
        kayitlar: [...kayitlar].sort((a, b) => new Date(b.tarih) - new Date(a.tarih)),
      }))
      .sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  }, [urunFiyatGruplari, karsilastirmaArama]);

  const baskaGruplari = useMemo(() => {
    const map = {};
    urunler.forEach((u) => {
      if ((u.baskasiAdet || 0) > 0) {
        const key = (u.kimIcin || "").trim() || "İsim belirtilmedi";
        if (!map[key]) map[key] = [];
        map[key].push(u);
      }
    });
    return map;
  }, [urunler]);

  const siralaAZ = () =>
    setUrunler((prev) => [...prev].sort((a, b) => a.ad.localeCompare(b.ad, "tr")));

  const yukariTasi = (index) => {
    if (index === 0) return;
    setUrunler((prev) => {
      const arr = [...prev];
      [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
      return arr;
    });
  };

  const asagiTasi = (index) => {
    setUrunler((prev) => {
      if (index === prev.length - 1) return prev;
      const arr = [...prev];
      [arr[index], arr[index + 1]] = [arr[index + 1], arr[index]];
      return arr;
    });
  };

  const formuTemizle = () => {
    setAd("");
    setMarketAdi("");
    setFiyat("");
    setMiktar("");
    setKacTane(1);
    setFormBaskasi(0);
    setFormKimIcin("");
    setFormKm("");
    setBirim("gram");
    setEditingId(null);
    setGirisModu("toplam");
    setKgFiyati("");
  };

  const gecmiseEkle = (isim) => {
    if (!isim || isim === "Ürün") return;
    setUrunGecmisi((prev) => {
      if (prev.some((n) => n.toLocaleLowerCase("tr") === isim.toLocaleLowerCase("tr"))) return prev;
      return [isim, ...prev].slice(0, 200);
    });
  };

  const hesaplaBirimFiyati = (f, m, b) =>
    f > 0 && m > 0 ? (f / m) * birimBoleni(b) : null;

  const [fisMetni, setFisMetni] = useState("");

  const fisMetniAyristir = () => {
    setTaramaHata("");
    setTaramaSonuclari([]);
    try {
      const temiz = fisMetni.trim().replace(/```json|```/g, "").replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'").trim();
      const dizi = JSON.parse(temiz);
      if (!Array.isArray(dizi) || dizi.length === 0) throw new Error("Liste boş veya format hatalı");
      setTaramaSonuclari(
        dizi.map((u, i) => {
          const birimT = u.birim === "adet" ? "adet" : u.birim === "litre" ? "litre" : "gram";
          const fiyatT = Number(String(u.fiyat ?? "").replace(",", ".")) || 0;
          // Gramaj yoksa 1 gram varsaymak absürt kg fiyatı üretir; boş bırakıp işaretsiz getiriyoruz.
          const miktarT = Number(String(u.miktar ?? "").replace(",", ".")) || (birimT === "adet" ? 1 : 0);
          return { gid: i, ad: u.ad || "Ürün", birim: birimT, fiyat: fiyatT, miktar: miktarT, kacTane: Number(u.kacTane) || 1, dahil: fiyatT > 0 && miktarT > 0 };
        })
      );
    } catch (err) {
      setTaramaHata("Bu metin okunamadı: " + (err && err.message ? err.message : "bilinmeyen hata") + ". Claude'un verdiği JSON'u eksiksiz yapıştırdığından emin ol.");
    }
  };

  const taramaAlanGuncelle = (gid, alan, deger) =>
    setTaramaSonuclari((prev) => prev.map((s) => (s.gid === gid ? { ...s, [alan]: deger } : s)));

  const taramaDahilToggle = (gid) =>
    setTaramaSonuclari((prev) => prev.map((s) => (s.gid === gid ? { ...s, dahil: !s.dahil } : s)));

  const taramaKapat = () => {
    setTaramaAcik(false);
    setTaramaSonuclari([]);
    setTaramaHata("");
    setFisMetni("");
  };

  const taramaListeyeEkle = () => {
    const eklenecekler = taramaSonuclari.filter((s) => s.dahil && s.ad.trim() && s.fiyat > 0 && s.miktar > 0);
    if (eklenecekler.length === 0) return;
    const yeniler = eklenecekler.map((s, i) => ({
      id: Date.now() + i,
      ad: s.ad.trim(),
      birim: s.birim,
      fiyat: s.fiyat,
      miktar: s.miktar,
      kacTane: s.kacTane || 1,
      birimFiyati: hesaplaBirimFiyati(s.fiyat, s.miktar, s.birim),
      satirToplami: s.fiyat * (s.kacTane || 1),
      girisModu: s.birim === "adet" ? "birimFiyati" : "toplam", // fişteki fiyat tek bir ürünün fiyatıdır
      baskasiAdet: 0,
      kimIcin: "",
      marketAdi: "",
    }));
    setUrunler((prev) => [...yeniler, ...prev]);
    eklenecekler.forEach((s) => gecmiseEkle(s.ad.trim()));
    taramaKapat();
  };

  const kaydet = () => {
    if (!gecerli) return;
    const isim = ad.trim() || "Ürün";
    gecmiseEkle(isim);
    const baskaSayi = Math.min(formBaskasi || 0, kacTane);
    const baskaKim = baskaSayi > 0 ? formKimIcin.trim() : "";
    const kmDeger = birim === "litre" ? kmOku(formKm) : 0;
    if (editingId) {
      setUrunler((prev) =>
        prev.map((u) =>
          u.id === editingId
            ? {
                ...u,
                ad: isim,
                birim,
                fiyat: fiyatNum,
                miktar: miktarNum,
                kacTane,
                birimFiyati,
                satirToplami,
                girisModu,
                baskasiAdet: baskaSayi,
                kimIcin: baskaKim,
                km: kmDeger || undefined,
                marketAdi: marketAdi.trim(),
              }
            : u
        )
      );
    } else {
      setUrunler((prev) => [
        { id: Date.now(), ad: isim, birim, fiyat: fiyatNum, miktar: miktarNum, kacTane, birimFiyati, satirToplami, girisModu, baskasiAdet: baskaSayi, kimIcin: baskaKim, ...(kmDeger ? { km: kmDeger } : {}), marketAdi: marketAdi.trim() },
        ...prev,
      ]);
    }
    const duzenlemeydi = !!editingId;
    formuTemizle();
    if (duzenlemeydi) setFormAcik(false); // düzenleme bitti: pencere kapanır; yeni üründe açık kalır
    toastGoster(duzenlemeydi ? `✓ ${isim} güncellendi` : `✓ ${isim} listeye eklendi`);
  };

  const formAc = () => { setMod("liste"); setFormAcik(true); };
  const formKapat = () => { if (editingId) formuTemizle(); setFormAcik(false); };
  useEffect(() => {
    if (!formAcik) return;
    const tus = (e) => { if (e.key === "Escape" && !onay) formKapat(); };
    document.addEventListener("keydown", tus);
    return () => document.removeEventListener("keydown", tus);
  });

  const duzenle = (u) => {
    setEditingId(u.id);
    setAd(u.ad === "Ürün" ? "" : (u.ad || ""));
    setMarketAdi(u.marketAdi || "");
    setBirim(u.birim);
    const alanlar = kayittanFiyatAlanlari(u, u.kacTane);
    setGirisModu(alanlar.girisModu);
    setFiyat(alanlar.fiyatMetni);
    setKgFiyati(alanlar.kgFiyatMetni);
    setMiktar(sayiMetni(u.miktar));
    setKacTane(u.kacTane);
    setFormBaskasi(Math.min(u.baskasiAdet || 0, u.kacTane));
    setFormKm(u.km ? String(u.km) : "");
    setFormKimIcin(u.kimIcin || "");
    setFormAcik(true);
  };

  const sil = (id) => {
    const u = urunler.find((x) => x.id === id);
    onayIste({
      baslik: "Ürünü sil",
      mesaj: <>{urunAdiGoster(u && u.ad)} listeden silinecek. Bu ürünü silmek istediğinize emin misiniz?</>,
      onEvet: () => {
        geriAlGoster(`“${u ? u.ad : "Ürün"}” silindi`, anlikGoruntu());
        setUrunler((prev) => prev.filter((x) => x.id !== id));
        if (editingId === id) formuTemizle();
      },
    });
  };
  const listeyiTemizle = () => {
    onayIste({
      baslik: "Listeyi temizle",
      mesaj: <>Listedeki <b style={{ color: INK }}>{urunler.length} ürünün tamamı</b> silinecek. Emin misiniz?</>,
      evet: "Evet, temizle",
      onEvet: () => { geriAlGoster(`${urunler.length} ürün silindi`, anlikGoruntu()); setUrunler([]); setKayitliArsivId(null); formuTemizle(); },
    });
  };
  const paraFmt = (n) => (Number(n) || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const miktarFmt = (n) => (Number(n) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 });

  // Yedek metni sadece yedek paneli açıkken hazırlanır. (Eskiden her dokunuşta tüm geçmiş yeniden
  // metne çevriliyordu; büyük bir geçmişte bu, mobilde her tuşa basışta takılmaya yol açıyordu.)
  const yedekJson = useMemo(
    () => (yedekAcik ? JSON.stringify({ urunler, urunGecmisi, gecmisAlisverisler, kartKampanyalari, kuralTipleri, favoriler, marketAdlari, odenenler }) : ""),
    [yedekAcik, urunler, urunGecmisi, gecmisAlisverisler, kartKampanyalari, kuralTipleri, favoriler, marketAdlari, odenenler]
  );
  const yedekMetniOlustur = () => yedekJson || JSON.stringify({ urunler, urunGecmisi, gecmisAlisverisler, kartKampanyalari, kuralTipleri, favoriler, marketAdlari, odenenler });

  const yedekTextareaRef = useRef(null);

  // Yedek metnini görünen metin kutusunda tamamen seçer. Kutu salt-okunur DEĞİL (iPhone salt-okunur kutularda
  // "Tümünü Seç / Kopyala" menüsünü göstermiyor); klavye açılmasın diye inputMode="none" kullanılıyor.
  const yedekMetniniSec = () => {
    const el = yedekTextareaRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      el.select();
      el.setSelectionRange(0, el.value.length);
    } catch (e) { /* önemli değil */ }
  };

  // Panoya kopyala. iPhone için bilinen güvenilir yöntem: ekran dışına geçici bir metin kutusu koy,
  // salt-okunur yapıp (klavye açılmasın) içeriğini seç ve dokunma anında, beklemeden "copy" komutunu çalıştır.
  const panoyaKopyalaEski = (metin) => {
    const el = document.createElement("textarea");
    el.value = metin;
    el.setAttribute("readonly", "");
    el.style.cssText = `position:absolute; left:-9999px; top:${window.pageYOffset || document.documentElement.scrollTop || 0}px; font-size:12pt; border:0; padding:0; margin:0;`;
    document.body.appendChild(el);
    let ok = false;
    try {
      el.focus({ preventScroll: true });
      el.select();
      el.setSelectionRange(0, metin.length);
      ok = !!(document.execCommand && document.execCommand("copy"));
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(el);
    try { window.getSelection && window.getSelection().removeAllRanges(); } catch (e) { /* önemli değil */ }
    return ok;
  };

  const yedekKopyala = () => {
    const metin = yedekMetniOlustur();
    const sonuc = (ok) => {
      if (ok) {
        setYedekMesaj("✓ Panoya kopyalandı. Notlar'a yapıştırıp kontrol et — metin geliyorsa yedeğin tamam.");
      } else {
        yedekMetniniSec();
        setYedekMesaj("Bu ekran otomatik kopyalamaya izin vermedi. Metin kutusundaki yazının tamamı seçildi: seçili yazıya bir kez dokun, çıkan menüden 'Kopyala'yı seç. Menü çıkmazsa kutuya basılı tutup 'Tümünü Seç' → 'Kopyala' yap.");
      }
      setTimeout(() => setYedekMesaj(""), 12000);
    };
    // 1) Modern pano API'si (dokunma anında, ilk iş olarak çağrılmalı)
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      let bitti = false;
      navigator.clipboard.writeText(metin).then(
        () => { if (!bitti) { bitti = true; yedekAlindiIsaretle(); sonuc(true); } },
        () => { if (!bitti) { bitti = true; const ok = panoyaKopyalaEski(metin); if (ok) yedekAlindiIsaretle(); sonuc(ok); } }
      );
      return;
    }
    // 2) Eski yöntem
    const ok = panoyaKopyalaEski(metin);
    if (ok) yedekAlindiIsaretle();
    sonuc(ok);
  };

  // Yedeği dosya olarak ver: önce telefonun Paylaş menüsü ("Dosyalar'a Kaydet", Notlar, WhatsApp...),
  // olmazsa normal indirme.
  const yedekIndir = async () => {
    const metin = yedekMetniOlustur();
    const dosyaAdi = `market-listem-yedek-${yerelGunAnahtari(new Date())}.json`;
    try {
      const dosya = new File([metin], dosyaAdi, { type: "application/json" });
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [dosya] })) {
        await navigator.share({ files: [dosya], title: "Market Listem yedeği" });
        yedekAlindiIsaretle();
        setYedekMesaj("✓ Yedek paylaşıldı / kaydedildi.");
        setTimeout(() => setYedekMesaj(""), 9000);
        return;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return; // kullanıcı paylaşımı kapattı
      // izin yoksa normal indirmeye geç
    }
    try {
      const url = URL.createObjectURL(new Blob([metin], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = dosyaAdi;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      yedekAlindiIsaretle();
      setYedekMesaj("İndirme başlatıldı. Dosya inmediyse bu ekran indirmeye izin vermiyor; 'Kopyala'yı kullan.");
    } catch (e) {
      setYedekMesaj("Bu ekranda dosya indirilemedi — 'Kopyala'yı kullan.");
    }
    setTimeout(() => setYedekMesaj(""), 9000);
  };

  // Yedek dosyasından (.json / .txt) geri yükle
  const yedekDosyaRef = useRef(null);
  const yedekDosyadanYukle = (e) => {
    const dosya = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!dosya) return;
    const okuyucu = new FileReader();
    okuyucu.onload = () => yedekIceAktar(String(okuyucu.result || ""));
    okuyucu.onerror = () => setYedekMesaj("Dosya okunamadı.");
    okuyucu.readAsText(dosya);
  };

  const yedekIceAktar = (metinHam) => {
    // Kayıtlı veriler daha okunmadan içe aktarılırsa otomatik kaydetme atlanıp yedek kaybolabilir.
    if (!yuklendi) { setYedekMesaj("Uygulama henüz açılıyor, birkaç saniye sonra tekrar dene."); return; }
    try {
      const kaynak = typeof metinHam === "string" ? metinHam : iceAktarMetni;
      const temiz = kaynak.trim().replace(/^\uFEFF/, "").replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
      const obj = JSON.parse(temiz);
      if (!Array.isArray(obj.urunler)) throw new Error("'urunler' listesi bulunamadı — bu doğru bir yedek metni değil");
      const gelenGecmis = Array.isArray(obj.gecmisAlisverisler) ? obj.gecmisAlisverisler : Array.isArray(obj.arsiv) ? obj.arsiv : null;
      setUrunler(listeOnar(obj.urunler));
      if (Array.isArray(obj.urunGecmisi)) setUrunGecmisi(gecmisOnar(obj.urunGecmisi));
      if (gelenGecmis) setGecmisAlisverisler(arsivOnar(gelenGecmis));
      if (Array.isArray(obj.kartKampanyalari)) setKartKampanyalari(kampanyaOnar(obj.kartKampanyalari));
      if (kuralTipiOnar(obj.kuralTipleri)) setKuralTipleri(kuralTipiOnar(obj.kuralTipleri));
      if (Array.isArray(obj.favoriler)) setFavoriler(favoriOnar(obj.favoriler));
      if (Array.isArray(obj.marketAdlari)) setMarketAdlari(marketAdlariOnar(obj.marketAdlari));
      if (obj.odenenler && typeof obj.odenenler === "object" && !Array.isArray(obj.odenenler)) setOdenenler(obj.odenenler);
      formuTemizle();
      setArsivDraft(null);
      // Yedekten dönüldüyse, okunamadığı için kilitlenen kısımlar artık bu yedekle kaydedilebilir
      DEPO_ANAHTARLARI.forEach((k) => {
        okunamayanlar.current.delete(k);
        if (!(k in sonKaydedilen.current)) sonKaydedilen.current[k] = "";
      });
      setOkumaSorunu([]);
      setIceAktarMetni("");
      setYedekMesaj(`✓ ${obj.urunler.length} ürün, ${(gelenGecmis || []).length} alışveriş geri yüklendi.`);
    } catch (e) {
      setYedekMesaj(`Okunamadı: ${e.message}`);
    }
  };

  // Renkler: telefon koyu moddaysa koyu tema otomatik uygulanır
  const INK = koyu ? "#E6ECE8" : "#16241C";
  const GREEN = koyu ? "#45AE87" : "#1F7A5C";
  const CORAL = koyu ? "#FF7A5C" : "#F0603F";
  const PURPLE = koyu ? "#A08CFF" : "#6E52F0";
  const MUTED = koyu ? "#97A59D" : "#7A867F";
  const BG = koyu ? "#0E1411" : "#F4F5F2";
  const SOFT = koyu ? "#202B25" : "#F1F3EF";   // form alanlarının zemini
  const LINE = koyu ? "#26322C" : "#E8EBE6";   // ince ayırıcı çizgiler
  const FAINT = koyu ? "#68766E" : "#A9B2AC";
  const CARD = koyu ? "#17201B" : "#FFFFFF";   // kart zemini
  const DOLGU = koyu ? "#27392F" : "#16241C";  // koyu dolgulu düğmeler ve toplam çubuğu
  const PASIF = koyu ? "#2C3631" : "#D9DDD8";  // pasif düğme
  const UST_ZEMIN = koyu ? "rgba(14,20,17,0.86)" : "rgba(244,245,242,0.88)";
  const NAV_ZEMIN = koyu ? "rgba(23,32,27,0.94)" : "rgba(255,255,255,0.94)";
  const SEC_YESIL = koyu ? "#1D3B2F" : "#D6F0E1", SEC_YESIL_YAZI = koyu ? "#94E2C2" : "#145C45";
  const SEC_MOR = koyu ? "#2B2752" : "#E3E1FB", SEC_MOR_YAZI = koyu ? "#C9BFFF" : "#4535A8";
  const GOLGE = koyu ? "0 1px 2px rgba(0,0,0,0.3), 0 8px 20px -12px rgba(0,0,0,0.7)" : "0 1px 2px rgba(22,36,28,0.04), 0 6px 18px -10px rgba(22,36,28,0.18)";
  const temaDegiskenleri = {
    "--ml-ink": INK, "--ml-green": GREEN, "--ml-coral": CORAL, "--ml-purple": PURPLE, "--ml-muted": MUTED,
    "--ml-soft": SOFT, "--ml-line": LINE, "--ml-card": CARD, "--ml-golge": GOLGE,
    "--ml-sec-yesil": SEC_YESIL, "--ml-sec-yesil-yazi": SEC_YESIL_YAZI, "--ml-green-soft": `${GREEN}24`, "--ml-coral-soft": `${CORAL}1C`, "--ml-purple-soft": `${PURPLE}1A`, "--ml-bg": BG, colorScheme: koyu ? "dark" : "light",
  };

  // Eklerken fiyat ipucu: bilinen bir ürünse son alışla ve en ucuz fiyatla karşılaştırır
  const fiyatIpucu = formAcik ? fiyatIpucuHTML(urunFiyatGruplari[ad.trim().toLocaleLowerCase("tr")], birim, birimFiyati) : "";
  const filtreliArsiv = filtreAktif ? gecmisAlisverislerSirali.filter((a) => arsivFiltreUyar(a, gFiltre)) : gecmisAlisverislerSirali;
  const filtreSecenekleri = (() => {
    const marketler = new Set(), aylar = new Set();
    gecmisAlisverisler.forEach((a) => {
      aylar.add(ayAnahtari(a.tarih));
      const am = arsivMarketi(a); if (am) marketler.add(am);
      a.urunler.forEach((u) => { const m = urunMarketi(u, a); if (m) marketler.add(m); });
    });
    return { marketler: [...marketler].sort((x, y) => x.localeCompare(y, "tr")), aylar: [...aylar].sort().reverse() };
  })();
  // Ürün adları ekranı (sadece o sekme açıkken hesaplanır)
  const adlarHTML = mod === "gecmis" && gecmisSekme === "adlar" ? (() => {
    const market = adTur === "market";
    const liste = market ? marketIstatistik(gecmisAlisverisler, urunler, marketAdlari) : urunAdiIstatistik(gecmisAlisverisler, urunler, urunGecmisi);
    // "Bunlar farklı" listesi: market grupları "m:" önekiyle tutulur
    const farkli = farkliAdlar.filter((x) => (market ? x.startsWith("m:") : !x.startsWith("m:"))).map((x) => (market ? x.slice(2) : x));
    return adlarEkraniHTML({ liste, gruplar: benzerAdGruplari(liste, farkli, market ? marketlerBenzerMi : adlarBenzerMi), arama: adArama, secili: adSecili, duzenlenen: adDuzenle, tur: adTur });
  })() : "";
  // Fiyat değişimi özetindeki düğmeler: ay değiştir / ürüne dokununca geçmişini aç
  const fiyatOzetTikla = (e) => {
    const t = e.target.closest && e.target.closest("[data-action]");
    if (!t || t.disabled) return;
    if (t.dataset.action === "fiyat-ay") setFiyatAy(t.dataset.ay);
    else if (t.dataset.action === "fiyat-urun") {
      const kk = t.dataset.ad.trim().toLocaleLowerCase("tr");
      const bulunan = fiyatKarsilastirma.find((x) => x.ad.trim().toLocaleLowerCase("tr") === kk);
      const ad = bulunan ? bulunan.ad : t.dataset.ad;
      setKarsilastirmaArama("");
      setAcikKarsilastirma(ad);
      setTimeout(() => {
        const hedef = [...document.querySelectorAll("[data-fiyat-ad]")].find((x) => x.dataset.fiyatAd === ad);
        if (hedef) hedef.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  };
  // Özet kartı içindeki düğmeler (ay değiştir)
  const ozetTikla = (e) => {
    const t = e.target.closest && e.target.closest("[data-action='ozet-ay']");
    if (t && !t.disabled) setOzetAy(t.dataset.ay);
  };

  // Raf başı hesaplayıcı sonuçları (pencere açıkken)
  const hesapR = hesapAcik ? hesapSonucHTML({ sonuc: hesapSonuclari(hesap.secenekler), gecmis: hesapGecmisiHesapla() }) : null;

  return (
    <div ref={kokRef} lang="tr" className="min-h-screen flex justify-center" style={{ ...temaDegiskenleri, background: BG, color: INK, fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, Inter, sans-serif", fontSize: 13, fontVariantNumeric: "tabular-nums", WebkitFontSmoothing: "antialiased" }}>
      <style>{`
        @keyframes mlPanelGir { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes mlPerdeGir { from { opacity: 0; } to { opacity: 1; } }
        .ml-panel { animation: mlPanelGir .26s cubic-bezier(.2,.9,.3,1); display: flex; flex-direction: column; min-height: min(calc(660px + env(safe-area-inset-bottom, 0px)), calc(100% - 24px - env(safe-area-inset-top, 0px))); }
        .ml-panel > * { flex-shrink: 0; } /* pencere yüksekliği sabit: seçim değişince içerik kaymaz */
        .ml-perde { animation: mlPerdeGir .2s ease-out; }
        .ml-input { width: 100%; font-size: 15px; padding: 10px 12px; border-radius: 12px; border: 1px solid transparent; outline: none; background: ${SOFT}; color: ${INK}; transition: border-color .15s, background .15s; }
        .ml-input:focus { border-color: rgba(31,122,92,0.45); background: #fff; }
        .ml-input::placeholder { color: #B3BBB5; }
        .ml-etiket { display: block; font-size: 9.5px; color: ${MUTED}; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding-left: 2px; margin-bottom: 4px; }
        .ml-segment { display: flex; gap: 3px; padding: 3px; background: ${SOFT}; border-radius: 11px; }
        .ml-segment button { flex: 1; min-width: 0; min-height: 44px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; border-radius: 8px; padding: 5px 6px; font-size: 11.5px; font-weight: 650; color: ${MUTED}; line-height: 1.2; transition: background .15s, color .15s, box-shadow .15s; }
        .ml-segment small { display: block; font-size: 9.5px; font-weight: 500; color: ${FAINT}; margin-top: 1px; }
        .ml-segment button.aktif { background: ${SEC_YESIL}; color: ${SEC_YESIL_YAZI}; box-shadow: inset 0 0 0 1px rgba(31,122,92,0.28); }
        .ml-segment button.aktif small { color: ${SEC_YESIL_YAZI}; opacity: .75; }
        .ml-segment.fiyat button.aktif { background: ${SEC_MOR}; color: ${SEC_MOR_YAZI}; box-shadow: inset 0 0 0 1px rgba(110,82,240,0.28); }
        .ml-segment.kucuk { background: ${CARD}; }
        .ml-input:focus { background: ${CARD} !important; }
        /* Geçmiş: özet, grafik, market karşılaştırma */
        .ml-grafik { margin: 4px 0 10px; border-radius: 12px; background: var(--ml-soft); padding: 8px 6px 2px; color: var(--ml-ink); }
        .ml-grafik svg { display: block; width: 100%; height: auto; }
/* ---- Borçlar / Yakıt ---- */
        .borc-sayfa{margin:0 16px 16px;}
        .borc-bos{background:var(--ml-card); border-radius:18px; box-shadow:var(--ml-golge); padding:22px 18px; text-align:center; font-size:12px; color:var(--ml-muted); line-height:1.5;}
        .borc-bos b{display:block; font-size:14px; color:var(--ml-ink); margin-bottom:4px;}
        .borc-bos-kucuk{padding:10px; font-size:11.5px; color:var(--ml-muted); text-align:center;}
        .borc-ozet{background:linear-gradient(135deg, var(--ml-purple), #8B72FF); color:#fff; border-radius:18px; padding:14px 16px; margin-bottom:10px; box-shadow:0 8px 20px -12px rgba(110,82,240,.8);}
        .borc-ozet-ust{display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11.5px; font-weight:650; opacity:.95;}
        .borc-ozet-tutar{font-size:28px; font-weight:800; letter-spacing:-.02em; margin-top:4px;}
        .borc-ozet-alt{font-size:11px; opacity:.85; margin-top:2px;}
        .borc-goster{border:1px solid rgba(255,255,255,.45); background:rgba(255,255,255,.12); color:#fff; font-size:10.5px; font-weight:700; padding:4px 9px; border-radius:999px; cursor:pointer;}
        .borc-goster.active{background:#fff; color:var(--ml-purple);}
        .borc-kart{background:var(--ml-card); border-radius:16px; box-shadow:var(--ml-golge); margin-bottom:8px; overflow:hidden; color:var(--ml-ink);}
        .borc-kart.kapandi{opacity:.7;}
        .borc-ust{display:flex; align-items:center; gap:10px; padding:12px 14px; cursor:pointer;}
        .borc-avatar{width:34px; height:34px; border-radius:50%; background:var(--ml-purple-soft); color:var(--ml-purple); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:14px; flex-shrink:0;}
        .borc-sol{flex:1; min-width:0;}
        .borc-ad{font-size:13.5px; font-weight:750;}
        .borc-alt{font-size:10.5px; color:var(--ml-muted); margin-top:1px;}
        .borc-tutar{font-size:15px; font-weight:800; color:var(--ml-purple); white-space:nowrap; display:flex; align-items:center; gap:6px;}
        .borc-kart.kapandi .borc-tutar{color:var(--ml-muted);}
        .borc-ok{color:var(--ml-muted); font-size:13px; font-weight:600;}
        .borc-butonlar{display:flex; gap:6px; padding:0 14px 12px;}
        .borc-butonlar button{flex:1; border:none; border-radius:10px; padding:9px 6px; font-size:11.5px; font-weight:750; cursor:pointer;}
        .borc-gonder{background:var(--ml-soft); color:var(--ml-ink);}
        .borc-tumu{background:var(--ml-green); color:#fff;}
        .borc-kalemler{border-top:1px solid var(--ml-line); padding:6px 8px 10px;}
        .borc-kalem{display:flex; align-items:center; gap:10px; padding:8px 6px; border-bottom:1px solid var(--ml-line); cursor:pointer;}
        .borc-kalem:last-of-type{border-bottom:none;}
        .borc-kalem input{width:18px; height:18px; accent-color:var(--ml-green); flex-shrink:0; margin:0;}
        .borc-kalem-metin{flex:1; min-width:0; display:flex; flex-direction:column;}
        .borc-kalem-metin b{font-size:12.5px; font-weight:650;}
        .borc-kalem-metin small{font-size:10px; color:var(--ml-muted);}
        .borc-kalem-tutar{font-size:12.5px; font-weight:750; white-space:nowrap;}
        .borc-kalem.odendi .borc-kalem-metin b,.borc-kalem.odendi .borc-kalem-tutar{text-decoration:line-through; color:var(--ml-muted);}
        .borc-ipucu{font-size:10px; color:var(--ml-muted); padding:6px 6px 0;}
        .yakit-ozet{display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-bottom:10px;}
        .yakit-ozet div,.yakit-tuketim div{background:var(--ml-card); border-radius:14px; box-shadow:var(--ml-golge); padding:10px 8px; text-align:center; display:flex; flex-direction:column;}
        .yakit-ozet span,.yakit-tuketim span{font-size:9.5px; color:var(--ml-muted); font-weight:650;}
        .yakit-ozet b,.yakit-tuketim b{font-size:15px; font-weight:800; color:var(--ml-ink); margin-top:2px;}
        .yakit-ozet small,.yakit-tuketim small{font-size:9.5px; color:var(--ml-muted);}
        .yakit-tur{background:var(--ml-card); border-radius:16px; box-shadow:var(--ml-golge); padding:12px 14px; margin-bottom:10px; color:var(--ml-ink);}
        .yakit-tur-ust{display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:13.5px; margin-bottom:8px;}
        .yakit-fiyat{font-size:13px; font-weight:750;}
        .yakit-fiyat em{font-style:normal; font-size:10.5px; font-weight:750; margin-left:4px;}
        .yakit-fiyat em.artti{color:var(--ml-coral);} .yakit-fiyat em.azaldi{color:var(--ml-green);}
        .yakit-tuketim{display:grid; grid-template-columns:repeat(3,1fr); gap:6px;}
        .yakit-tuketim div{background:var(--ml-soft); box-shadow:none;}
        .yakit-ipucu{font-size:11px; color:var(--ml-muted); line-height:1.45; background:var(--ml-soft); border-radius:10px; padding:8px 10px;}
        .yakit-baslik{font-size:11px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; color:var(--ml-muted); margin:14px 2px 6px;}
        .yakit-baslik span{font-weight:600; margin-left:4px;}
        .yakit-liste{background:var(--ml-card); border-radius:16px; box-shadow:var(--ml-golge); overflow:hidden;}
        .yakit-satir{display:flex; align-items:center; gap:10px; padding:10px 12px; border-bottom:1px solid var(--ml-line); color:var(--ml-ink);}
        .yakit-satir:last-child{border-bottom:none;}
        .yakit-sol{flex:1; min-width:0; display:flex; flex-direction:column; gap:1px;}
        .yakit-sol b{font-size:12.5px; font-weight:700;}
        .yakit-sol small{font-size:10.5px; color:var(--ml-muted);}
        .yakit-sol strong{color:var(--ml-ink); font-weight:700;}
        .yakit-sol .yakit-hesap{color:var(--ml-green); font-weight:650;}
        .yakit-km{display:flex; flex-direction:column; align-items:center; gap:2px; flex-shrink:0;}
        .yakit-km span{font-size:9px; color:var(--ml-muted); font-weight:700;}
        .yakit-km input{width:78px; padding:6px 8px; border-radius:8px; border:1px solid var(--ml-line); background:var(--ml-soft); color:var(--ml-ink); font-size:12.5px; text-align:right; outline:none;}
        /* ---- Raf başı hesaplayıcı ---- */
        .hesap-aciklama{font-size:11.5px; color:var(--ml-muted); margin:0 0 10px; line-height:1.45;}
        #hesap-ad{width:100%; margin-bottom:10px;}
        .hesap-secenekler{display:grid; grid-template-columns:1fr 1fr; gap:8px;}
        .hesap-kart{background:var(--ml-soft); border-radius:14px; padding:10px; display:flex; flex-direction:column; gap:6px;}
        .hesap-kart-ust{display:flex; align-items:center; justify-content:space-between;}
        .hesap-kart-ust b{width:24px; height:24px; border-radius:50%; background:var(--ml-card); display:flex; align-items:center; justify-content:center; font-size:12px; color:var(--ml-ink);}
        .hesap-sil{border:none; background:none; color:var(--ml-muted); font-size:13px; cursor:pointer; padding:2px 4px;}
        .hesap-kart label{font-size:9.5px; font-weight:700; color:var(--ml-muted); text-transform:uppercase; letter-spacing:.03em; display:flex; flex-direction:column; gap:3px;}
        .hesap-kart input{width:100%; min-width:0; padding:8px 9px !important; font-size:15px !important; border-radius:9px; border:1px solid transparent; background:var(--ml-card); color:var(--ml-ink); text-transform:none;}
        .hesap-miktar{display:flex; gap:4px;}
        .hesap-miktar select{flex-shrink:0; width:58px; border-radius:9px; border:1px solid var(--ml-line); background:var(--ml-card); color:var(--ml-ink); font-size:13px; padding:0 4px;}
        .hesap-sonuc{background:var(--ml-card); border-radius:10px; padding:8px; text-align:center; display:flex; flex-direction:column; align-items:center; min-height:54px; justify-content:center; color:var(--ml-ink);}
        .hesap-sonuc b{font-size:16px; font-weight:800;}
        .hesap-sonuc small{font-size:10px; color:var(--ml-muted);}
        .hesap-sonuc em{font-style:normal; font-size:10px; font-weight:750; margin-top:2px;}
        .hesap-sonuc em.ucuz,.ucuz{color:var(--ml-green);} .hesap-sonuc em.pahali,.pahali{color:var(--ml-coral);} .hesap-sonuc em.esit{color:var(--ml-muted);}
        .hesap-sonuc.kazanan{background:var(--ml-sec-yesil); box-shadow:inset 0 0 0 1.5px var(--ml-green);}
        .hesap-sonuc.bos{color:var(--ml-muted);}
        .hesap-ekle{width:100%; margin-top:8px; border:1px dashed var(--ml-line); background:none; color:var(--ml-green); font-weight:750; font-size:12px; padding:10px; border-radius:12px; cursor:pointer;}
        .hesap-ozet,.hesap-uyari,.hesap-gecmis{margin-top:10px; border-radius:12px; padding:10px 12px; font-size:12.5px; line-height:1.45;}
        .hesap-ozet{background:var(--ml-sec-yesil); color:var(--ml-sec-yesil-yazi);}
        .hesap-ozet.soluk{background:var(--ml-soft); color:var(--ml-muted);}
        .hesap-uyari{background:var(--ml-coral-soft); color:var(--ml-coral);}
        .hesap-gecmis{background:var(--ml-soft); color:var(--ml-ink); font-size:11.5px;}
        /* ---- Aktarım ---- */
        .aktarim-baslik{font-size:13px; font-weight:800; color:var(--ml-ink); margin:0 0 6px;}
        .aktarim-adim{margin:0 0 10px; padding-left:18px; font-size:11.5px; color:var(--ml-muted); line-height:1.5;}
        .aktarim-adim b{color:var(--ml-ink);}
        .save-btn.ana{background:var(--ml-green); color:#fff; border:none;}
        .aktarim-not{font-size:10.5px; color:var(--ml-muted); margin:10px 0 0; line-height:1.45;}
        .km-alan label small{font-weight:500; color:var(--ml-muted); text-transform:none; letter-spacing:0;}
        /* Favoriler */
        .fav-sayfa .fav-yildiz { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; color: var(--ml-muted); flex-shrink: 0; }
        .fav-sayfa .fav-yildiz svg { width: 15px; height: 15px; }
        .fav-sayfa .fav-yildiz.dolu { color: ${FAV_SARI}; }
        .fav-arama-sonuc { background: var(--ml-card); border-radius: 12px; box-shadow: var(--ml-golge); margin-bottom: 12px; overflow: hidden; }
        .fav-arama-satir { width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-bottom: 1px solid var(--ml-line); text-align: left; color: var(--ml-ink); }
        .fav-arama-satir:last-child { border-bottom: none; }
        .fav-arama-satir .ad { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; }
        .fav-arama-satir .f { font-size: 11px; color: var(--ml-muted); white-space: nowrap; }
        .fav-bos-sonuc { padding: 12px; font-size: 12px; color: var(--ml-muted); text-align: center; }
        .fav-bos { background: var(--ml-card); border-radius: 18px; box-shadow: var(--ml-golge); padding: 22px 18px; text-align: center; font-size: 12px; color: var(--ml-muted); line-height: 1.5; margin-top: 8px; }
        .fav-bos b { display: block; font-size: 14px; color: var(--ml-ink); margin-bottom: 4px; }
        .fav-uyari { background: var(--ml-green-soft); color: var(--ml-green); border-radius: 12px; padding: 10px 12px; font-size: 12px; line-height: 1.45; margin-bottom: 10px; }
        .fav-araclar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
        .fav-sirala { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
        .fav-sirala::-webkit-scrollbar { display: none; }
        .fav-sirala button, .fav-grupla { flex-shrink: 0; padding: 6px 10px; border-radius: 999px; border: 1px solid var(--ml-line); background: var(--ml-card); color: var(--ml-ink); font-size: 11px; font-weight: 650; white-space: nowrap; }
        .fav-sirala button.active, .fav-grupla.active { background: var(--ml-sec-yesil); color: var(--ml-sec-yesil-yazi); border-color: rgba(31,122,92,.35); }
        .fav-grup-baslik { font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--ml-muted); margin: 14px 2px 6px; }
        .fav-grup-baslik span { font-weight: 600; margin-left: 4px; }
        .fav-kart { background: var(--ml-card); border-radius: 18px; box-shadow: var(--ml-golge); margin-bottom: 8px; overflow: hidden; border: 1px solid transparent; color: var(--ml-ink); }
        .fav-kart.hedefte { border-color: rgba(31,122,92,.45); background: linear-gradient(0deg, var(--ml-green-soft), var(--ml-green-soft)), var(--ml-card); }
        .fav-ust { display: flex; justify-content: space-between; gap: 10px; padding: 12px 14px 6px; cursor: pointer; }
        .fav-sol { min-width: 0; flex: 1; }
        .fav-ad { font-size: 13.5px; font-weight: 750; line-height: 1.3; }
        .fav-alt { font-size: 10.5px; color: var(--ml-muted); margin-top: 2px; }
        .fav-sag { display: flex; flex-direction: column; align-items: flex-end; flex-shrink: 0; }
        .fav-fiyat { font-size: 16px; font-weight: 800; white-space: nowrap; }
        .fav-fiyat small { font-size: 10px; font-weight: 600; color: var(--ml-muted); margin-left: 1px; }
        .fav-sag-alt { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
        .fav-spark { width: 64px; height: 22px; }
        .fav-degisim { font-size: 10.5px; font-weight: 750; padding: 1px 6px; border-radius: 999px; white-space: nowrap; }
        .fav-degisim.artti { background: var(--ml-coral-soft); color: var(--ml-coral); }
        .fav-degisim.azaldi { background: var(--ml-green-soft); color: var(--ml-green); }
        .fav-degisim.sabit { color: var(--ml-muted); }
        .fav-rozetler { display: flex; align-items: center; gap: 6px; padding: 2px 14px 10px; flex-wrap: wrap; }
        .fav-bosluk { flex: 1; }
        .fav-rozet { font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--ml-soft); color: var(--ml-muted); }
        .fav-rozet.hedef { background: var(--ml-green); color: #fff; }
        .fav-rozet.listede { background: var(--ml-sec-yesil); color: var(--ml-sec-yesil-yazi); }
        .fav-liste-btn { background: var(--ml-green); color: #fff; font-size: 11px; font-weight: 750; padding: 6px 12px; border-radius: 999px; }
        .fav-liste-btn:disabled { background: var(--ml-soft); color: var(--ml-muted); }
        .fav-detay { border-top: 1px solid var(--ml-line); padding: 10px 14px 12px; }
        .fav-detay .grafik-kutu, .fav-detay .ml-grafik { margin: 4px 0 8px; }
        .fav-istat { display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; margin: 8px 0 10px; }
        .fav-istat div { background: var(--ml-soft); border-radius: 10px; padding: 6px 8px; text-align: center; }
        .fav-istat span { display: block; font-size: 9.5px; color: var(--ml-muted); }
        .fav-istat b { font-size: 12.5px; }
        .fav-hedef { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; background: var(--ml-soft); border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; }
        .fav-hedef label { font-size: 11px; font-weight: 700; width: 100%; }
        .fav-hedef input { flex: 1; min-width: 90px; padding: 7px 9px; border-radius: 8px; border: 1px solid var(--ml-line); background: var(--ml-card); color: var(--ml-ink); font-size: 13px; outline: none; }
        .fav-hedef button { background: var(--ml-green); color: #fff; font-size: 11px; font-weight: 700; padding: 8px 12px; border-radius: 8px; }
        .fav-hedef button.sil { background: var(--ml-card); color: var(--ml-coral); border: 1px solid var(--ml-line); }
        .fav-gecmis-baslik { font-size: 9px; color: var(--ml-muted); font-weight: 700; margin-bottom: 6px; }
        .fav-gecmis { border-radius: 10px; overflow: hidden; background: var(--ml-bg); }
        .fav-gecmis button { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border-bottom: 1px solid var(--ml-line); text-align: left; }
        .fav-gecmis button:last-child { border-bottom: none; }
        .fav-gecmis .t { font-size: 10.5px; font-weight: 600; }
        .fav-gecmis .m { font-size: 9.5px; color: var(--ml-muted); }
        .fav-gecmis .f { display: flex; align-items: center; gap: 6px; font-size: 11px; white-space: nowrap; }
        .fav-gecmis .f .artti { color: var(--ml-coral); font-size: 9.5px; font-weight: 700; }
        .fav-gecmis .f .azaldi { color: var(--ml-green); font-size: 9.5px; font-weight: 700; }
        .fav-cikar { margin-top: 10px; color: var(--ml-coral); font-size: 11.5px; font-weight: 700; padding: 4px 0; }
        .ozet-kart { margin: 0 0 14px; border-radius: 18px; padding: 14px; background: var(--ml-card); box-shadow: var(--ml-golge); color: var(--ml-ink); }
        .ozet-ust { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .ozet-ay { font-size: 13px; font-weight: 750; }
        .ozet-ok { width: 30px; height: 30px; border-radius: 9px; border: 1px solid var(--ml-line); background: var(--ml-card); color: var(--ml-ink); font-size: 15px; display: flex; align-items: center; justify-content: center; }
        .ozet-ok:disabled { opacity: .3; }
        .ozet-toplam { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; margin-top: 8px; }
        .ozet-alt { font-size: 11px; color: var(--ml-muted); margin-top: 2px; }
        .pahali { color: var(--ml-coral); font-weight: 700; } .ucuz { color: var(--ml-green); font-weight: 700; }
        .cubuk-grafik { display: flex; align-items: flex-end; gap: 8px; height: 84px; margin-top: 14px; padding-bottom: 18px; }
        .cubuk { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; position: relative; }
        .cubuk i { display: block; width: 100%; max-width: 34px; border-radius: 7px 7px 3px 3px; background: var(--ml-green-soft); min-height: 3px; }
        .cubuk.secili i { background: var(--ml-green); }
        .cubuk span { position: absolute; bottom: -17px; font-size: 9.5px; color: var(--ml-muted); font-weight: 600; }
        .dagilim { margin-top: 14px; }
        .dagilim-baslik { font-size: 9.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--ml-muted); margin: 0 0 6px; }
        .dagilim-satir { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 2px 10px; align-items: center; margin-bottom: 7px; font-size: 12px; }
        .dagilim-satir .ad { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
        .dagilim-satir .tutar { font-weight: 700; font-size: 11.5px; }
        .dagilim-satir .bar { grid-column: 1 / -1; height: 5px; border-radius: 99px; background: var(--ml-soft); overflow: hidden; }
        .dagilim-satir .bar i { display: block; height: 100%; border-radius: 99px; background: var(--ml-green); }
        .dagilim-satir .bar i.mor { background: var(--ml-purple); }
        .ml-bolum-baslik { font-size: 13px; font-weight: 780; margin: 0 0 8px 2px; color: var(--ml-ink); }
        .market-ozet { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 10px; }
        .market-ozet span { font-size: 11px; font-weight: 650; padding: 5px 9px; border-radius: 999px; background: var(--ml-green-soft); color: var(--ml-green); }
        .ml-kart-liste { border-radius: 18px; overflow: hidden; background: var(--ml-card); box-shadow: var(--ml-golge); margin-bottom: 18px; }
        .mk-satir { padding: 10px 14px; border-bottom: 1px solid var(--ml-line); }
        .mk-satir:last-child { border-bottom: none; }
        .mk-ust { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
        .mk-ad { font-size: 12.5px; font-weight: 650; min-width: 0; color: var(--ml-ink); }
        .mk-tasarruf { font-size: 11px; font-weight: 750; color: var(--ml-green); white-space: nowrap; }
        .mk-fiyatlar { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 6px; }
        .mk-fiyat { font-size: 10.5px; padding: 3px 8px; border-radius: 7px; background: var(--ml-soft); color: var(--ml-muted); font-weight: 600; }
        .mk-fiyat.en-ucuz { background: var(--ml-sec-yesil); color: var(--ml-sec-yesil-yazi); }
        .ml-bos { text-align: center; padding: 28px 16px; color: var(--ml-muted); font-size: 12.5px; }
        .ml-bos b { display: block; color: var(--ml-ink); font-size: 14px; margin-bottom: 3px; }
        .fiyat-ipucu { margin-top: -4px; margin-bottom: 10px; border-radius: 12px; padding: 8px 11px; font-size: 11.5px; line-height: 1.45; background: var(--ml-soft); color: var(--ml-muted); }
        .fiyat-ipucu b { color: var(--ml-ink); }
        .ml-filtre { flex: 1; min-width: 0; font-size: 12.5px; padding: 7px 20px 7px 8px; border-radius: 10px; border: 1px solid var(--ml-line); background: var(--ml-card); color: var(--ml-ink); -webkit-appearance: none; appearance: none; background-image: linear-gradient(45deg,transparent 50%,var(--ml-muted) 50%),linear-gradient(135deg,var(--ml-muted) 50%,transparent 50%); background-position: calc(100% - 13px) 52%, calc(100% - 9px) 52%; background-size: 4px 4px; background-repeat: no-repeat; }
  .ad-aciklama{ font-size:11.5px; color:var(--ml-muted); line-height:1.45; margin:0 2px 12px; }
        .ad-baslik{ font-size:13px; font-weight:780; margin:0 2px 8px; display:flex; align-items:center; gap:6px; }
        .ad-baslik span{ font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px; background:var(--ml-green-soft); color:var(--ml-green); }
        .ad-grup{ border-radius:16px; background:var(--ml-card); box-shadow:var(--ml-golge); padding:6px; margin-bottom:10px; }
        .ad-secenek{ display:flex; align-items:center; gap:10px; padding:8px 8px; border-radius:11px; cursor:pointer; }
        .ad-secenek:has(input[type=radio]:checked){ background:var(--ml-sec-yesil); }
        .ad-secenek input[type=radio]{ width:18px; height:18px; accent-color:var(--ml-green); flex-shrink:0; margin:0; }
        .ad-metin{ display:flex; flex-direction:column; min-width:0; flex:1; }
        .ad-metin b{ font-size:13px; font-weight:650; color:var(--ml-ink); word-break:break-word; }
        .ad-metin small{ font-size:10.5px; color:var(--ml-muted); margin-top:1px; }
        .ad-ozel{ flex:1; min-width:0; font-size:14px !important; padding:8px 10px !important; }
        .ad-uyari{ margin:4px 8px 2px; font-size:11px; line-height:1.4; color:var(--ml-coral); background:rgba(240,96,63,0.12); border-radius:9px; padding:7px 9px; }
        .ad-butonlar{ display:flex; gap:6px; padding:6px 4px 2px; }
        .ad-butonlar button, .ad-satir.duzenle button{ flex:1; border:none; border-radius:10px; padding:10px 8px; font-size:12px; font-weight:750; cursor:pointer; }
        .ad-ana{ background:var(--ml-green); color:#fff; }
        .ad-ikincil{ background:var(--ml-soft); color:var(--ml-ink); }
        .ad-liste{ border-radius:16px; overflow:hidden; background:var(--ml-card); box-shadow:var(--ml-golge); margin-bottom:20px; }
        .ad-satir{ display:flex; align-items:center; gap:10px; padding:9px 12px; border-bottom:1px solid var(--ml-line); }
        .ad-satir:last-child{ border-bottom:none; }
        .ad-satir.duzenle{ gap:6px; }
        .ad-satir.duzenle .ad-yeni{ flex:2; min-width:0; font-size:14px !important; padding:8px 10px !important; }
        .ad-satir.duzenle button{ flex:0 0 auto; padding:9px 11px; }
        .ad-kutu{ width:22px; height:22px; border-radius:7px; border:2px solid var(--ml-line); background:var(--ml-card); color:#fff; font-size:12px; font-weight:900; flex-shrink:0; cursor:pointer; padding:0; display:flex; align-items:center; justify-content:center; }
        .ad-kutu.dolu{ background:var(--ml-green); border-color:var(--ml-green); }
        .ad-kalem{ border:none; background:none; font-size:14px; padding:4px 6px; cursor:pointer; border-radius:8px; flex-shrink:0; }
        .ad-bos{ text-align:center; padding:18px 14px; font-size:12.5px; color:var(--ml-muted); background:var(--ml-card); border-radius:16px; box-shadow:var(--ml-golge); margin-bottom:10px; }
        .ad-bos small{ font-size:11px; }
        .ad-ipucu{ font-size:11.5px; color:var(--ml-muted); margin:0 2px 8px; }
        .ad-ekle{ display:flex; gap:6px; margin:0 0 16px; align-items:flex-start; }
        .ad-ekle-kutu{position:relative; flex:1; min-width:0; display:flex;}
        .ad-ekle-kutu .ad-ekle-input{width:100%;}
        .ad-ekle-oneri{display:none; position:absolute; left:0; right:0; top:calc(100% + 4px); z-index:30; background:var(--ml-card); border:1px solid var(--ml-line); border-radius:12px; box-shadow:0 12px 28px -12px rgba(22,36,28,.35); overflow:hidden auto; max-height:300px;}
        .ad-ekle-oneri.acik{display:block;}
        .ad-ekle-oneri-baslik{font-size:10px; font-weight:750; color:var(--ml-muted); padding:8px 12px 4px; letter-spacing:.02em;}
        .ad-ekle-oneri button{width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 12px; border:none; background:none; text-align:left; cursor:pointer; color:var(--ml-ink); border-top:1px solid var(--ml-line);}
        .ad-ekle-oneri button span{font-size:13px; font-weight:600; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
        .ad-ekle-oneri button small{font-size:10px; color:var(--ml-muted); white-space:nowrap; flex-shrink:0;}
        .ad-ekle-oneri button.vurgu,.ad-ekle-oneri button:hover{background:var(--ml-sec-yesil);}
        .ad-ekle-oneri-not{font-size:9.5px; color:var(--ml-muted); padding:6px 12px 8px; border-top:1px solid var(--ml-line);}
        .ad-ekle-input{ flex:1; min-width:0; padding:9px 11px; border-radius:10px; border:1px solid var(--ml-line); background:var(--ml-card); color:var(--ml-ink); font-size:13px; outline:none; }
        .ad-ekle .ad-ana{ flex-shrink:0; padding:0 14px; border-radius:10px; font-size:12px; font-weight:750; }
  .cubuk.artis i{ background:rgba(240,96,63,0.18); }
        .cubuk.secili.artis i{ background:var(--ml-coral); }
        .fo-grafik{ height:100px; padding-top:14px; }
        .cubuk b{ font-size:9px; font-weight:700; color:var(--ml-muted); margin-bottom:3px; white-space:nowrap; }
        .cubuk.secili b{ color:var(--ml-ink); }
        .fo-satir{ width:100%; border:none; background:none; padding:4px 0; text-align:left; cursor:pointer; color:var(--ml-ink); font-family:inherit; }
        .fo-alt{ grid-column:1 / -1; font-size:10px; color:var(--ml-muted); margin-top:-1px; }
        .dagilim-satir .bar i.artis{ background:var(--ml-coral); }
        .fo-not{ font-size:10.5px; color:var(--ml-muted); margin:10px 0 0; line-height:1.4; }
        .ozet-toplam.pahali, .dagilim-satir .tutar.pahali { color: var(--ml-coral); }
        .ozet-toplam.ucuz, .dagilim-satir .tutar.ucuz { color: var(--ml-green); }
  .grafik-baslik{ font-size:9.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; color:var(--ml-muted); margin:2px 4px 2px; }
        .market-harcama{ border-radius:16px; background:var(--ml-card); box-shadow:var(--ml-golge); padding:12px 12px 6px; margin-bottom:10px; }
        .mh-ust{ display:flex; flex-direction:column; gap:1px; margin:0 2px 8px; }
        .mh-ust b{ font-size:14px; font-weight:750; color:var(--ml-ink); }
        .mh-ust span{ font-size:11px; color:var(--ml-muted); }
        .mh-tek{ font-size:11.5px; color:var(--ml-muted); padding:4px 2px 8px; }
        .alisveris-dagilim{ border-radius:12px; background:var(--ml-soft); padding:10px 10px 4px; margin:0 0 10px; }
        .alisveris-dagilim .dagilim-satir{ margin-bottom:6px; }
        .alisveris-dagilim .bar{ background:var(--ml-card); }
        .dagilim-satir .tutar em{ font-style:normal; font-weight:600; color:var(--ml-muted); font-size:10.5px; margin-left:3px; }
        .ozet-kart .ml-grafik{ margin-top:12px; }
        .ad-tur { display: flex; gap: 3px; padding: 3px; margin: 0 0 12px; background: var(--ml-soft); border-radius: 11px; }
        .ad-tur button { flex: 1; border-radius: 8px; padding: 8px 4px; font-size: 12px; font-weight: 650; color: var(--ml-muted); }
        .ad-tur button.active { background: ${SEC_MOR}; color: ${SEC_MOR_YAZI}; box-shadow: inset 0 0 0 1px rgba(110,82,240,0.28); }
        .ad-ozel, .ad-yeni { border-radius: 10px; border: 1px solid transparent; outline: none; background: var(--ml-soft); color: var(--ml-ink); }
        .ad-ozel:focus, .ad-yeni:focus { border-color: var(--ml-green); background: var(--ml-card); }
        .ml-filtre.dolu { border-color: var(--ml-green); color: var(--ml-green); font-weight: 650; }
        .ml-segment.kucuk button { min-height: 38px; font-size: 10.5px; padding: 4px 5px; }
      `}</style>
      <div className="w-full relative" style={{ maxWidth: 440, paddingBottom: altBarYuksekligi + 24 || 160 }}>
        {/* Üst çubuk */}
        <div
          className="sticky top-0 px-4 pb-2.5 flex items-center justify-between gap-2"
          style={{ zIndex: 30, paddingTop: "calc(10px + env(safe-area-inset-top, 0px))", background: UST_ZEMIN, backdropFilter: "saturate(1.6) blur(14px)", WebkitBackdropFilter: "saturate(1.6) blur(14px)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center justify-center shrink-0" style={{ width: 30, height: 30, borderRadius: 9, background: GREEN }}>
              <ShoppingBasket size={16} color="#fff" strokeWidth={2.2} />
            </div>
            <div>
              <h1 className="text-[15px] leading-tight" style={{ fontWeight: 750, color: INK, letterSpacing: "-0.01em" }}>Market Listem</h1>
              <p className="text-[10.5px]" style={{ color: MUTED }}>
                {new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}
              </p>
            </div>
          </div>
          <div className="flex items-center">
            {mod === "liste" && urunler.length > 0 && (
              <>
                <button onClick={siralaAZ} className="flex items-center gap-1 text-[11px] px-2 py-1.5 rounded-lg" style={{ color: GREEN, fontWeight: 650 }}>
                  <ArrowDownAZ size={13} /> A–Z
                </button>
                <button onClick={listeyiTemizle} className="text-[11px] px-2 py-1.5 rounded-lg" style={{ color: MUTED, fontWeight: 650 }}>
                  Temizle
                </button>
              </>
            )}
            <button
              onClick={() => setHesapAcik(true)}
              aria-label="Hangisi ucuz?"
              title="Hangisi ucuz? (raf başı hesaplayıcı)"
              className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center"
              style={{ color: MUTED }}
            >
              <Scale size={19} strokeWidth={2} />
            </button>
            {/* Yedek alt menüden çıktı: sağ üstteki simgeyle açılır */}
            <button
              onClick={() => { setMod(mod === "yedek" ? "liste" : "yedek"); try { window.scrollTo({ top: 0 }); } catch (e) {} }}
              aria-label="Yedek"
              className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center"
              style={{ color: mod === "yedek" ? GREEN : MUTED, background: mod === "yedek" ? `${GREEN}1A` : "transparent" }}
            >
              <Upload size={19} strokeWidth={2} />
            </button>
          </div>
        </div>

        {!yuklendi && (
          <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: CARD, border: `1px solid ${GREEN}22` }}>
            <span className="w-3 h-3 rounded-full animate-spin" style={{ border: `2px solid ${GREEN}33`, borderTopColor: GREEN }} />
            <span className="text-[11px]" style={{ color: MUTED, fontWeight: 600 }}>Kayıtlı listen ve geçmişin yükleniyor…</span>
          </div>
        )}
        {okumaSorunu.length > 0 && (
          <div className="mx-4 mb-2 rounded-xl px-3 py-2.5" style={{ background: `${CORAL}12`, border: `1px solid ${CORAL}55` }}>
            <div className="text-[11px]" style={{ color: CORAL, fontWeight: 700 }}>Kayıtlı verilerin bir kısmı okunamadı</div>
            <div className="text-[10px] mt-0.5" style={{ color: INK }}>
              Bağlantı sorunu olabilir. Verilerin silinmesin diye bu kısımlarda yaptığın değişiklikler şimdilik kaydedilmiyor.
            </div>
            <button
              onClick={() => verileriYukle(okumaSorunu)}
              className="mt-1.5 px-3 py-1 rounded-full text-[10.5px]"
              style={{ background: CORAL, color: "#fff", fontWeight: 700 }}
            >
              Tekrar dene
            </button>
          </div>
        )}
        {kayitSorunu && okumaSorunu.length === 0 && (
          <div className="mx-4 mb-2 rounded-xl px-3 py-2" style={{ background: `${CORAL}12`, border: `1px solid ${CORAL}55` }}>
            <div className="text-[10.5px]" style={{ color: CORAL, fontWeight: 700 }}>Son değişiklik henüz kaydedilemedi — otomatik tekrar deneniyor.</div>
            <div className="text-[9.5px]" style={{ color: INK }}>Uygulamayı kapatmadan önce "yedekle"den bir yedek almanı öneririm.</div>
          </div>
        )}
        {/* Sayfa başlığı */}
        <div className="flex items-baseline justify-between mt-1.5 mb-2.5" style={{ marginLeft: 18, marginRight: 18 }}>
          <h2 className="text-[20px]" style={{ fontWeight: 780, letterSpacing: "-0.02em", color: INK }}>
            {mod === "gecmis" ? "Geçmiş" : mod === "puan" ? "Kart puanı" : mod === "yedek" ? "Yedek" : mod === "favori" ? "Favoriler" : "Alışveriş listesi"}
          </h2>
          <span className="text-[11px]" style={{ color: MUTED }}>
            {mod === "liste" && urunler.length > 0 ? `${aktifKategori || "Market"} · ${urunler.length} kalem · ${toplamAdet} ürün${urunler.some((x) => x.sepette) ? ` · ${urunler.filter((x) => x.sepette).length}/${urunler.length} sepette` : ""}`
              : mod === "gecmis" && gecmisAlisverisler.length > 0 ? `${gecmisAlisverisler.length} alışveriş` : mod === "yedek" ? `Sürüm ${UYGULAMA_SURUMU}` : mod === "favori" && favoriler.length > 0 ? `${favoriler.length} ürün` : ""}
          </span>
        </div>

        {mod === "yedek" && (
          <div className="mx-4 mb-3 rounded-2xl p-3.5" style={{ background: CARD, boxShadow: GOLGE }}>
            <p className="text-[13px] mb-1.5" style={{ color: INK, fontWeight: 800 }}>📲 Başka cihaza aktar</p>
            <ol className="text-[11.5px] mb-2.5" style={{ color: MUTED, lineHeight: 1.5, paddingLeft: 18, listStyle: "decimal" }}>
              <li>Bu cihazda <b style={{ color: INK }}>Gönder</b>'e dokun, yedeği WhatsApp, e-posta, Drive ya da AirDrop ile diğer cihazına yolla.</li>
              <li>Diğer cihazda uygulamayı aç, Yedek'te <b style={{ color: INK }}>Birleştirerek yükle</b> ile o dosyayı seç.</li>
            </ol>
            <button onClick={yedekIndir} className="w-full py-2.5 rounded-xl text-[12.5px]" style={{ background: GREEN, color: "#fff", fontWeight: 750 }}>📤 Gönder (paylaş menüsü)</button>
            <input ref={yedekBirlestirDosyaRef} type="file" accept=".json,.txt,application/json,text/plain" onChange={yedekBirlestirDosyadan} style={{ display: "none" }} />
            <button onClick={() => yedekBirlestirDosyaRef.current && yedekBirlestirDosyaRef.current.click()} className="w-full mt-2 py-2.5 rounded-xl text-[12.5px]" style={{ background: CARD, color: GREEN, border: `1px solid ${LINE}`, fontWeight: 750 }}>🔀 Birleştirerek yükle</button>
            <p className="text-[10.5px] mt-2.5" style={{ color: MUTED, lineHeight: 1.45 }}>Birleştirme bu cihazdaki kayıtları silmez; dosyadaki yeni alışverişleri ve değişiklikleri ekler. Aynı kayıt iki cihazda farklı düzeltildiyse dosyadaki hali alınır. Yanlışlık olursa hemen “Geri al” diyebilirsin.</p>
            {yedekMesaj && <p className="text-[10.5px] mt-1.5" style={{ color: GREEN, fontWeight: 650 }}>{yedekMesaj}</p>}
          </div>
        )}
        {mod === "yedek" && (
          <div className="mx-4 rounded-2xl p-3.5 space-y-3" style={{ background: CARD, boxShadow: GOLGE }}>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10.5px]" style={{ color: INK, fontWeight: 700 }}>Yedek al</span>
                <div className="flex items-center gap-1.5">
                  <button onClick={yedekIndir} className="text-[10px] px-2 py-1 rounded-full" style={{ background: CARD, color: GREEN, fontWeight: 700, border: `1px solid ${GREEN}55` }}>
                    Dosya olarak kaydet
                  </button>
                  <button onClick={yedekKopyala} className="text-[10px] px-2 py-1 rounded-full" style={{ background: GREEN, color: "#fff", fontWeight: 700 }}>
                    Kopyala
                  </button>
                </div>
              </div>
              <textarea
                ref={yedekTextareaRef}
                value={yedekJson}
                onChange={() => { /* yedek metni değiştirilemez */ }}
                inputMode="none"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onFocus={yedekMetniniSec}
                className="w-full text-[9px] p-2 rounded-lg outline-none"
                style={{ background: BG, color: MUTED, fontFamily: "inherit", height: 60, resize: "none" }}
              />
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className="text-[9px]" style={{ color: MUTED }}>Bu metni kopyalayıp Notlar'a yapıştırırsan, depolama sorunu düzelene kadar listeni kaybetmezsin. ({(yedekJson.length / 1024).toFixed(0)} KB)</p>
                <button onClick={yedekMetniniSec} className="text-[9.5px] px-2 py-1 rounded-full shrink-0" style={{ background: BG, color: INK, fontWeight: 700 }}>Tümünü seç</button>
              </div>
            </div>
            <div>
              <span className="text-[10.5px]" style={{ color: INK, fontWeight: 700 }}>Yedekten geri yükle</span>
              <span className="text-[9.5px] ml-1" style={{ color: MUTED }}>("İçe Aktar" bu cihazdakileri dosyadakiyle değiştirir)</span>
              <textarea
                value={iceAktarMetni}
                onChange={(e) => setIceAktarMetni(e.target.value)}
                placeholder="Daha önce kopyaladığın yedek metnini buraya yapıştır"
                className="w-full text-[9px] p-2 rounded-lg outline-none mt-1"
                style={{ background: BG, color: INK, fontFamily: "inherit", height: 50, resize: "none" }}
              />
              <input ref={yedekDosyaRef} type="file" accept=".json,.txt,application/json,text/plain" onChange={yedekDosyadanYukle} style={{ display: "none" }} />
              <button
                onClick={() => yedekDosyaRef.current && yedekDosyaRef.current.click()}
                className="w-full mt-1.5 py-1.5 rounded-lg text-[10px]"
                style={{ background: CARD, color: CORAL, fontWeight: 700, border: `1px solid ${CORAL}66` }}
              >
                Yedek dosyası seç (.json / .txt)
              </button>
              <button
                onClick={() => yedekIceAktar()}
                disabled={!iceAktarMetni.trim()}
                className="w-full mt-1.5 py-1.5 rounded-lg text-[10px]"
                style={{ background: iceAktarMetni.trim() ? CORAL : PASIF, color: "#fff", fontWeight: 700 }}
              >
                İçe Aktar (değiştir)
              </button>
              <button
                onClick={() => yedekBirlestir(iceAktarMetni)}
                disabled={!iceAktarMetni.trim()}
                className="w-full mt-1.5 py-1.5 rounded-lg text-[10px]"
                style={{ background: iceAktarMetni.trim() ? GREEN : PASIF, color: "#fff", fontWeight: 700 }}
              >
                🔀 Metni birleştir
              </button>
            </div>
            {yedekMesaj && <p className="text-[9.5px]" style={{ color: GREEN, fontWeight: 600 }}>{yedekMesaj}</p>}
          </div>
        )}
        {mod === "yedek" && (
          <div className="mx-4 mt-3 rounded-2xl p-3.5" style={{ background: CARD, boxShadow: GOLGE }}>
            <p className="text-[12px] mb-2" style={{ color: MUTED, lineHeight: 1.45 }}>Tüm kayıtlı alışverişlerini Excel'de açılabilen bir tablo olarak al (her ürün bir satır).</p>
            <button onClick={excelAktar} className="w-full py-2.5 rounded-xl text-[12.5px]" style={{ background: CARD, color: GREEN, border: `1px solid ${LINE}`, fontWeight: 700 }}>📊 Excel'e aktar (.csv)</button>
          </div>
        )}
        {mod === "yedek" && (
          <div className="mx-4 mt-3">
            <button onClick={() => setTanilamaAcik((v) => !v)} className="text-[11px] py-1" style={{ color: MUTED, fontWeight: 600 }}>
              {tanilamaAcik ? "Teşhis bilgisini gizle" : "Teşhis bilgisini göster ›"}
            </button>
            {tanilamaAcik && (
              <div className="mt-1 rounded-xl p-2.5" style={{ background: CARD, boxShadow: GOLGE }}>
                <pre className="text-[9.5px] whitespace-pre-wrap" style={{ color: INK, fontFamily: "ui-monospace, Menlo, monospace" }}>{tanilama}</pre>
              </div>
            )}
          </div>
        )}

        {mod === "liste" && <>
        {sonYedek !== null && yedekErtele <= Date.now() && (gecmisAlisverisler.length > 0 || urunler.length > 0) && (!sonYedek || Date.now() - sonYedek >= 7 * 86400000) && (
          <div className="mx-4 mb-3 rounded-xl px-3 py-2.5 flex items-center gap-2.5" style={{ background: `${CORAL}17`, border: `1px solid ${CORAL}40` }}>
            <div className="flex-1 min-w-0 text-[11.5px]" style={{ color: INK, lineHeight: 1.4 }}>
              {sonYedek ? <>Son yedeğin <b style={{ color: CORAL }}>{Math.floor((Date.now() - sonYedek) / 86400000)} gün</b> önce alındı.</> : <>Henüz <b style={{ color: CORAL }}>hiç yedek almadın</b>.</>} Sohbet silinirse ya da depolama sorunu olursa listen kaybolabilir.
            </div>
            <button onClick={yedekHatirlatmayiErtele} className="text-[11.5px] px-1 py-1.5 shrink-0" style={{ color: MUTED, fontWeight: 700 }}>Sonra</button>
            <button onClick={() => setMod("yedek")} className="text-[11.5px] px-2.5 py-1.5 rounded-lg shrink-0" style={{ background: CORAL, color: "#fff", fontWeight: 750 }}>Yedek al</button>
          </div>
        )}
        {taramaAcik && (
          <div className="mx-4 mb-3 rounded-2xl p-4" style={{ background: CARD, boxShadow: GOLGE }}>
            {taramaSonuclari.length === 0 && (
              <div>
                <div className="rounded-xl p-3 mb-3" style={{ background: `${PURPLE}0C` }}>
                  <p className="text-[11.5px] leading-relaxed" style={{ color: INK }}>
                    <b>Nasıl çalışır:</b> Bu artifact kamerayı doğrudan açamıyor. Onun yerine:
                  </p>
                  <ol className="text-[11.5px] mt-1.5 space-y-1 pl-4" style={{ color: INK, listStyle: "decimal" }}>
                    <li>Fişin fotoğrafını <b>bu sohbete</b> (Claude'a mesaj olarak) gönder</li>
                    <li>Şunu yaz: <i>"bu fişteki ürünleri JSON olarak çıkar"</i></li>
                    <li>Claude'un verdiği JSON metnini kopyala, aşağıya yapıştır</li>
                  </ol>
                </div>
                <textarea
                  value={fisMetni}
                  onChange={(e) => setFisMetni(e.target.value)}
                  placeholder='[{"ad":"Tavuk göğsü","fiyat":161.4,"birim":"gram","miktar":850,"kacTane":1}, ...]'
                  className="w-full text-[10.5px] p-2.5 rounded-xl outline-none"
                  style={{ background: BG, color: INK, fontFamily: "inherit", height: 90, resize: "none" }}
                />
                {taramaHata && (
                  <div className="flex items-start gap-2 mt-2">
                    <AlertTriangle size={14} color={CORAL} className="shrink-0 mt-0.5" />
                    <span className="text-[11px]" style={{ color: CORAL }}>{taramaHata}</span>
                  </div>
                )}
                <div className="flex gap-2 mt-3">
                  <button onClick={taramaKapat} className="flex-1 py-2.5 rounded-xl text-[12px]" style={{ background: BG, color: INK, fontWeight: 700 }}>Kapat</button>
                  <button
                    onClick={fisMetniAyristir}
                    disabled={!fisMetni.trim()}
                    className="flex-1 py-2.5 rounded-xl text-[12px]"
                    style={{ background: fisMetni.trim() ? PURPLE : PASIF, color: "#fff", fontWeight: 700 }}
                  >
                    Ayrıştır
                  </button>
                </div>
              </div>
            )}
            {taramaSonuclari.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[12.5px]" style={{ fontWeight: 800, color: INK }}>Fişten {taramaSonuclari.length} ürün okundu</span>
                  <span className="text-[10px]" style={{ color: MUTED }}>kontrol et, gerekirse düzelt</span>
                </div>
                <div className="space-y-2 max-h-[360px] overflow-y-auto">
                  {taramaSonuclari.map((s) => (
                    <div key={s.gid} className="rounded-xl p-2.5" style={{ background: s.dahil ? `${PURPLE}0A` : BG }}>
                      <div className="flex items-center gap-2 mb-1.5">
                        <input type="checkbox" checked={s.dahil} onChange={() => taramaDahilToggle(s.gid)} style={{ accentColor: PURPLE }} />
                        <input
                          value={s.ad}
                          onChange={(e) => taramaAlanGuncelle(s.gid, "ad", e.target.value)}
                          className="flex-1 text-[12.5px] bg-transparent outline-none"
                          style={{ fontWeight: 700, color: INK }}
                        />
                      </div>
                      <div className="flex items-center gap-1.5 pl-6">
                        <select
                          value={s.birim}
                          onChange={(e) => taramaAlanGuncelle(s.gid, "birim", e.target.value)}
                          className="text-[10px] rounded-lg px-1.5 py-1 outline-none"
                          style={{ background: CARD, color: INK }}
                        >
                          <option value="gram">gram</option>
                          <option value="adet">adet</option>
                        </select>
                        <input
                          value={s.fiyat}
                          onChange={(e) => taramaAlanGuncelle(s.gid, "fiyat", parseFloat(e.target.value.replace(",", ".")) || 0)}
                          placeholder="fiyat"
                          className="w-16 text-[11px] rounded-lg px-1.5 py-1 outline-none"
                          style={{ background: CARD, color: INK, fontFamily: "inherit" }}
                        />
                        <input
                          value={s.miktar || ""}
                          onChange={(e) => taramaAlanGuncelle(s.gid, "miktar", parseFloat(e.target.value.replace(",", ".")) || 0)}
                          placeholder={s.birim === "gram" ? "gram?" : "adet?"}
                          className="w-16 text-[11px] rounded-lg px-1.5 py-1 outline-none"
                          style={{ background: CARD, color: INK, fontFamily: "inherit", outline: s.miktar > 0 ? "none" : `1px solid ${CORAL}` }}
                        />
                        <span className="text-[10px]" style={{ color: MUTED }}>× {s.kacTane}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-3">
                  <button onClick={taramaKapat} className="flex-1 py-2.5 rounded-xl text-[12px]" style={{ background: BG, color: INK, fontWeight: 700 }}>İptal</button>
                  <button onClick={taramaListeyeEkle} className="flex-1 py-2.5 rounded-xl text-[12px]" style={{ background: PURPLE, color: "#fff", fontWeight: 700 }}>
                    {taramaSonuclari.filter((s) => s.dahil).length} ürünü listeye ekle
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Search */}
        {urunler.length > 0 && (
          <div className="mx-4 mt-4 relative">
            <Search size={14} color={MUTED} className="absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder="Listede ara..."
              className="w-full text-[13px] py-2.5 pl-9 pr-8 rounded-xl outline-none"
              style={{ background: CARD, color: INK, boxShadow: "0 4px 14px -6px rgba(22,36,28,0.10)" }}
            />
            {arama && (
              <button onClick={() => setArama("")} className="absolute right-3 top-1/2 -translate-y-1/2" aria-label="Aramayı temizle">
                <X size={14} color={MUTED} />
              </button>
            )}
          </div>
        )}

        {toplamBaskasi > 0 && (
          <button
            onClick={() => setBaskaListesiAcik((v) => !v)}
            className="mx-4 mt-2.5 w-[calc(100%-2rem)] flex items-center justify-between rounded-xl px-3.5 py-2.5"
            style={{ background: `${PURPLE}12`, border: `1px solid ${PURPLE}30` }}
          >
            <div className="flex items-center gap-1.5">
              <User size={13} color={PURPLE} />
              <span className="text-[11.5px]" style={{ color: PURPLE, fontWeight: 700 }}>
                Başkaları için ({baskasiBirimSayisi} adet · {paraFmt(toplamBaskasi)}₺)
              </span>
            </div>
            <span className="text-[10px]" style={{ color: PURPLE }}>{baskaListesiAcik ? "gizle" : "göster"}</span>
          </button>
        )}

        {baskaListesiAcik && (
          <div className="mx-4 mt-2 rounded-2xl overflow-hidden" style={{ background: CARD, boxShadow: GOLGE }}>
            {Object.entries(baskaGruplari).map(([kisi, urunlerListesi], gi) => {
              const grupToplami = urunlerListesi.reduce((acc, u) => acc + u.fiyat * u.baskasiAdet, 0);
              return (
                <div key={kisi} style={{ borderTop: gi > 0 ? `1px solid ${LINE}` : "none" }}>
                  <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
                    <span className="text-[11.5px]" style={{ color: PURPLE, fontWeight: 800 }}>{kisi}</span>
                    <span className="text-[11.5px]" style={{ color: PURPLE, fontWeight: 800, fontFamily: "inherit" }}>{paraFmt(grupToplami)}₺</span>
                  </div>
                  {urunlerListesi.map((u) => (
                    <div key={u.id} className="flex items-center justify-between px-4 py-1.5">
                      <span className="text-[11.5px]" style={{ color: INK }}>
                        {u.ad} {u.kacTane > 1 ? `(${u.baskasiAdet}/${u.kacTane})` : ""}
                      </span>
                      <span className="text-[11px]" style={{ color: MUTED, fontFamily: "inherit" }}>{paraFmt(u.fiyat * u.baskasiAdet)}₺</span>
                    </div>
                  ))}
                  <div className="pb-2" />
                </div>
              );
            })}
          </div>
        )}

        {/* List */}
        {gosterilecekUrunler.length > 0 ? (
          <div className="mx-4 mt-3 rounded-3xl overflow-hidden" style={{ background: CARD, boxShadow: GOLGE }}>
            {/* Sepete atılanlar altta, üstü çizili; alınacaklar hep üstte */}
            {[...gosterilecekUrunler.filter((x) => !x.sepette), ...gosterilecekUrunler.filter((x) => x.sepette)].map((u, sira, dizi) => {
              const i = urunler.findIndex((x) => x.id === u.id);
              const sepetBasligi = u.sepette && (sira === 0 || !dizi[sira - 1].sepette);
              return (
              <React.Fragment key={u.id}>
              {sepetBasligi && (
                <div className="px-3.5 pt-2 pb-1.5 text-[10px] uppercase" style={{ letterSpacing: "0.05em", color: MUTED, fontWeight: 700, background: SOFT, borderBottom: `1px solid ${LINE}`, borderTop: sira > 0 ? `1px solid ${LINE}` : "none" }}>
                  ✓ Sepette ({dizi.filter((x) => x.sepette).length})
                </div>
              )}
              <div
                className="flex items-start gap-2 px-3 py-3 group"
                style={{
                  borderBottom: sira !== dizi.length - 1 && !(dizi[sira + 1] && dizi[sira + 1].sepette && !u.sepette) ? `1px solid ${LINE}` : "none",
                  background: editingId === u.id ? `${CORAL}0C` : u.baskasiAdet > 0 ? `${PURPLE}12` : "transparent",
                }}
              >
                <button
                  onClick={() => sepetToggle(u.id)}
                  aria-label={u.sepette ? "Sepetten çıkar" : "Sepete attım"}
                  aria-pressed={!!u.sepette}
                  className="shrink-0 flex items-center justify-center rounded-full"
                  style={{ width: 26, height: 26, marginTop: -1, border: `2px solid ${u.sepette ? GREEN : LINE}`, background: u.sepette ? GREEN : CARD, transition: "background .15s, border-color .15s" }}
                >
                  {u.sepette && <Check size={14} color="#fff" strokeWidth={3.2} />}
                </button>
                <button onClick={() => baskasiArttir(u.id)} className="shrink-0 mt-0.5" aria-label="Başkası için ayır">
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center transition-colors"
                    style={{ background: u.baskasiAdet > 0 ? PURPLE : BG }}
                  >
                    {u.baskasiAdet > 0 ? (
                      u.kacTane > 1 ? (
                        <span className="text-[8px]" style={{ color: "#fff", fontWeight: 800 }}>{u.baskasiAdet}/{u.kacTane}</span>
                      ) : (
                        <User size={12} color="#fff" />
                      )
                    ) : (
                      <User size={12} color={MUTED} />
                    )}
                  </div>
                </button>
                <div className="flex-1 min-w-0 pt-0.5" onClick={() => duzenle(u)} style={{ opacity: u.sepette ? 0.55 : 1, textDecoration: u.sepette ? "line-through" : "none", textDecorationColor: FAINT }}>
                  <div className="text-[12px] leading-snug flex flex-wrap items-center gap-1" style={{ fontWeight: 700, color: u.baskasiAdet > 0 ? PURPLE : INK, wordBreak: "break-word" }}>
                    <span>{u.ad}</span>
                    {favYildiz(u.ad)}
                    {u.kacTane === 0 && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: `${CORAL}18`, color: CORAL, fontWeight: 700 }}>almadım, fiyat takibi</span>
                    )}
                    {u.baskasiAdet > 0 && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: `${PURPLE}18`, color: PURPLE, fontWeight: 700 }}>
                        {u.kacTane > 1 ? `${u.baskasiAdet}/${u.kacTane}` : ""}{u.kimIcin ? ` ${u.kimIcin} için` : " başkası için"}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: MUTED }}>
                    {urunAltBilgi(u)}
                    {u.marketAdi && ` · ${u.marketAdi}`}
                  </div>
                  {u.baskasiAdet > 0 && (
                    <input
                      value={u.kimIcin || ""}
                      onChange={(e) => kimIcinGuncelle(u.id, e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="kimin için? (isim yaz)"
                      className="text-[10px] mt-1 px-2 py-1 rounded-lg outline-none w-full"
                      style={{ background: `${PURPLE}0F`, color: PURPLE }}
                    />
                  )}
                </div>
                <span className="text-[13px] shrink-0 mt-0.5" style={{ fontWeight: 700, color: u.baskasiAdet > 0 ? PURPLE : INK, opacity: u.sepette ? 0.55 : 1, textDecoration: u.sepette ? "line-through" : "none" }}>{paraFmt(u.satirToplami)}₺<AdetCarpim u={u} zemin={`${CORAL}18`} renk={CORAL} /></span>
                <div className="flex flex-col shrink-0">
                  <button onClick={() => yukariTasi(i)} disabled={i === 0} className="opacity-40 hover:opacity-100 transition-opacity disabled:opacity-10" aria-label="Yukarı taşı">
                    <ChevronUp size={13} color={INK} />
                  </button>
                  <button onClick={() => asagiTasi(i)} disabled={i === urunler.length - 1} className="opacity-40 hover:opacity-100 transition-opacity disabled:opacity-10" aria-label="Aşağı taşı">
                    <ChevronDown size={13} color={INK} />
                  </button>
                </div>
                <div className="flex flex-col shrink-0 gap-1.5 mt-0.5">
                  <button onClick={() => duzenle(u)} className="opacity-40 hover:opacity-100 transition-opacity" aria-label="Düzenle">
                    <Pencil size={12} color={GREEN} />
                  </button>
                  <button onClick={() => sil(u.id)} className="opacity-40 hover:opacity-100 transition-opacity" aria-label="Sil">
                    <Trash2 size={13} color={INK} />
                  </button>
                </div>
              </div>
              </React.Fragment>
              );
            })}
          </div>
        ) : urunler.length > 0 ? (
          <div className="mx-4 mt-6 flex flex-col items-center py-8 text-center">
            <Search size={26} color={MUTED} strokeWidth={1.5} />
            <p className="text-[12.5px] mt-2" style={{ color: MUTED }}>"{arama}" ile eşleşen ürün yok.</p>
          </div>
        ) : (
          !taramaAcik && (
          <div className="mx-6 mt-6 flex flex-col items-center py-7 text-center">
            <div className="flex items-center justify-center mb-3" style={{ width: 56, height: 56, borderRadius: 18, background: CARD, boxShadow: GOLGE }}>
              <Carrot size={26} color={GREEN} strokeWidth={1.7} />
            </div>
            <p className="text-[14px]" style={{ color: INK, fontWeight: 700 }}>Listen boş</p>
            <p className="text-[12.5px] mt-0.5" style={{ color: MUTED }}>Alttaki <b style={{ color: INK }}>+</b> düğmesiyle ürün ekle ya da fişinin fotoğrafından aktar.</p>
            <div className="flex gap-2 mt-4 flex-wrap justify-center">
              <button onClick={formAc} className="rounded-xl px-4 py-2.5 text-[12.5px]" style={{ background: GREEN, color: "#fff", fontWeight: 750 }}>+ Ürün ekle</button>
              <button onClick={() => setTaramaAcik(true)} className="rounded-xl px-3.5 py-2.5 text-[12.5px] flex items-center gap-1.5" style={{ background: CARD, color: INK, border: `1px solid ${LINE}`, fontWeight: 650 }}>
                <Camera size={14} /> Fişten ekle
              </button>
            </div>
          </div>
          )
        )}

        {urunler.length > 0 && (
          <div className="mx-4 mt-3" id="kaydet-karti">
            {!kaydetPaneliAcik ? (
              <>
              {kayitliArsiv && (
                <div className="text-[11.5px] rounded-xl px-3 py-2 mb-2" style={{ background: SEC_YESIL, color: SEC_YESIL_YAZI, lineHeight: 1.45 }}>
                  ✓ Bu liste Geçmiş'e <b>{kayitliArsiv.isim}</b> olarak kaydedildi. Değişiklik yaparsan aşağıdan tekrar kaydet; aynı kayıt güncellenir.
                </div>
              )}
              <button
                onClick={kaydetPaneliniAc}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[12px]"
                style={{ background: CARD, color: GREEN, fontWeight: 700, border: `1px solid ${GREEN}33` }}
              >
                <Check size={14} /> {kayitliArsiv ? "Değişiklikleri kaydet" : "Alışverişi bitir ve kaydet"}
              </button>
              </>
            ) : (
              <div className="rounded-xl p-3" style={{ background: CARD, border: `1px solid ${GREEN}33` }}>
                <span className="text-[10.5px]" style={{ color: MUTED, fontWeight: 600 }}>Alışveriş tarihi</span>
                <input
                  type="date"
                  value={kaydetTarih}
                  max={yerelGunAnahtari(new Date())}
                  onChange={(e) => setKaydetTarih(e.target.value)}
                  className="w-full text-[13px] py-2 px-3 rounded-lg outline-none mt-1"
                  style={{ background: BG, color: INK, fontFamily: "inherit" }}
                />
                <span className="text-[10.5px] mt-2 block" style={{ color: MUTED, fontWeight: 600 }}>Market / mağaza adı</span>
                <input
                  value={kaydetMarket}
                  onChange={(e) => setKaydetMarket(e.target.value)}
                  list="kaydet-market-listesi"
                  autoComplete="off"
                  placeholder="opsiyonel — örn. Gimat Gross"
                  className="w-full text-[13px] py-2 px-3 rounded-lg outline-none mt-1"
                  style={{ background: BG, color: INK }}
                />
                <datalist id="kaydet-market-listesi">
                  {tumMarketAdlari.map((m) => <option key={m} value={m} />)}
                </datalist>
                <div className="mt-2 px-2.5 py-2 rounded-lg" style={{ background: BG }}>
                  <div className="text-[9.5px]" style={{ color: MUTED, fontWeight: 600 }}>Kaydedilecek ad</div>
                  <div className="text-[13px] mt-0.5" style={{ color: INK, fontWeight: 700 }}>{kayitIsmiOlustur(kaydetTarih, kaydetMarket)}</div>
                </div>
                <span className="text-[10.5px] mt-2 block" style={{ color: MUTED, fontWeight: 600 }}>Kategori</span>
                {kategoriDugmeleri(false)}
                <input
                  value={tumKategoriler.includes(aktifKategori) ? "" : aktifKategori}
                  onChange={(e) => setAktifKategori(e.target.value || "Market")}
                  placeholder="ya da yeni bir kategori yaz"
                  className="w-full text-[11.5px] py-1.5 px-3 rounded-lg outline-none mt-1.5"
                  style={{ background: BG, color: INK }}
                />
                <div className="grid gap-1.5 mt-2" style={{ gridTemplateColumns: "1fr 1fr 1.6fr" }}>
                  <button onClick={() => setKaydetPaneliAcik(false)} className="py-2.5 px-1 rounded-lg text-[11.5px]" style={{ background: SOFT, color: MUTED, fontWeight: 700 }}>
                    Vazgeç
                  </button>
                  <button onClick={() => alisverisiKaydet(false)} className="py-2.5 px-1 rounded-lg text-[11.5px]" style={{ background: SEC_YESIL, color: SEC_YESIL_YAZI, fontWeight: 700 }}>
                    Kaydet
                  </button>
                  <button onClick={() => alisverisiKaydet(true)} className="py-2.5 px-1 rounded-lg text-[11.5px] leading-tight" style={{ background: GREEN, color: "#fff", fontWeight: 700 }}>
                    Kaydet ve yeni listeye başla
                  </button>
                </div>
                <p className="text-[10.5px] mt-2" style={{ color: MUTED, lineHeight: 1.4 }}>“Kaydet” Geçmiş'e kaydeder ama listeyi silmez; “Kaydet ve yeni listeye başla” kaydedip listeyi boşaltır.</p>
              </div>
            )}
          </div>
        )}
        </>}

        {mod === "gecmis" && (
          <div className="mx-4">
            <div className="ml-segment mb-3" role="tablist" style={{ overflowX: "auto", scrollbarWidth: "none" }}>
              {[["alisveris", "Alışverişler"], ["fiyat", "Fiyatlar"], ["market", "Marketler"], ["borc", "Borçlar"], ["yakit", "Yakıt"], ["adlar", "Adlar"]].map(([k, l]) => (
                <button key={k} onClick={() => { setGecmisSekme(k); setAcikAlisveris(null); }} className={gecmisSekme === k ? "aktif" : ""} style={{ minHeight: 36, flex: "1 0 auto", paddingLeft: 9, paddingRight: 9, whiteSpace: "nowrap" }}>{l}</button>
              ))}
            </div>
            {gecmisSekme === "market" && <div dangerouslySetInnerHTML={{ __html: marketKarsilastirmaHTML(urunFiyatGruplari) }} />}
            {gecmisSekme === "borc" && (
              <div
                className="borc-sayfa"
                onClick={borcTikla}
                onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target.getAttribute && e.target.getAttribute("role") === "button") { e.preventDefault(); e.target.click(); } }}
                dangerouslySetInnerHTML={{ __html: borclarHTML({ veri: borcVerisi(gecmisAlisverisler, odenenler), acikKey: borcAcik, odenenleriGoster: borcOdenenGoster }) }}
              />
            )}
            {gecmisSekme === "yakit" && (
              <div
                className="borc-sayfa"
                onBlur={(e) => yakitKmKaydet(e.target)}
                onKeyDown={(e) => { if (e.key === "Enter" && e.target.dataset && e.target.dataset.yakitKm !== undefined) { e.preventDefault(); e.target.blur(); } }}
                dangerouslySetInnerHTML={{ __html: yakitHTML({ veri: yakitVerisi(gecmisAlisverisler) }) }}
              />
            )}
            {gecmisSekme === "adlar" && (
              <>
                <div className="relative mb-3">
                  <Search size={14} color={MUTED} className="absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={adArama}
                    onChange={(e) => setAdArama(e.target.value)}
                    placeholder="Ad ara"
                    className="w-full text-[14px] py-2.5 pl-9 pr-3 rounded-xl outline-none"
                    style={{ background: CARD, color: INK, border: `1px solid ${LINE}` }}
                  />
                </div>
                <div
                  onClick={adlarTikla}
                  onInput={(e) => { if (e.target.classList && e.target.classList.contains("ad-ekle-input")) adEkleOneriGuncelle(e.target, adEkleListesi(), adTur === "market"); }}
                  onBlur={(e) => { if (e.target.classList && e.target.classList.contains("ad-ekle-input")) { const kok = e.currentTarget; setTimeout(() => { const a = document.activeElement; if (!a || !a.closest || !a.closest(".ad-ekle")) adEkleOneriKapat(kok); }, 180); } }}
                  onFocus={(e) => {
                    // "Doğru adı kendin yaz" kutusuna dokununca yanındaki seçenek seçilsin
                    if (e.target.classList && e.target.classList.contains("ad-ozel")) {
                      const r = e.target.closest(".ad-secenek") && e.target.closest(".ad-secenek").querySelector("input[type=radio]");
                      if (r) r.checked = true;
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.target.classList && e.target.classList.contains("ad-ekle-input")) {
                      if (adEkleTus(e, adEkleListesi(), adTur === "market")) return;
                    }
                    if (e.key === "Enter" && e.target.classList && e.target.classList.contains("ad-yeni")) {
                      e.preventDefault();
                      const b = e.target.closest(".ad-satir") && e.target.closest(".ad-satir").querySelector('[data-action="ad-duzenle-kaydet"]');
                      if (b) b.click();
                    }
                  }}
                  dangerouslySetInnerHTML={{ __html: adlarHTML }}
                />
              </>
            )}
            {gecmisSekme === "fiyat" && Object.keys(urunFiyatGruplari).length === 0 && (
              <div className="ml-bos"><b>Henüz fiyat geçmişi yok</b>Alışverişlerini kaydettikçe ürünlerin fiyat değişimleri burada görünür.</div>
            )}
            {gecmisSekme === "fiyat" && Object.keys(urunFiyatGruplari).length > 0 && (
              <div className="mb-4">
                <div onClick={fiyatOzetTikla} dangerouslySetInnerHTML={{ __html: fiyatOzetHTML(urunFiyatGruplari, fiyatAy) }} />
                <h2 className="text-[12.5px] mb-2 px-0.5" style={{ fontWeight: 800, color: INK }}>Fiyat Karşılaştırması</h2>
                <div className="relative mb-3">
                  <Search size={14} color={MUTED} className="absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={karsilastirmaArama}
                    onChange={(e) => setKarsilastirmaArama(e.target.value)}
                    placeholder="Ürün ara: geçmiş fiyatları ve marketleri gör..."
                    className="w-full text-[13px] py-2.5 pl-9 pr-8 rounded-xl outline-none"
                    style={{ background: CARD, color: INK, boxShadow: "0 4px 14px -6px rgba(22,36,28,0.1)" }}
                  />
                  {karsilastirmaArama && (
                    <button onClick={() => setKarsilastirmaArama("")} className="absolute right-3 top-1/2 -translate-y-1/2" aria-label="Aramayı temizle">
                      <X size={14} color={MUTED} />
                    </button>
                  )}
                </div>

                {karsilastirmaArama.trim() ? (
                  karsilastirmaAramaSonucu.length > 0 ? (
                    <div className="rounded-2xl overflow-hidden" style={{ background: CARD, boxShadow: GOLGE }}>
                      {karsilastirmaAramaSonucu.map((sonuc, idx) => (
                        <div key={sonuc.ad + idx} style={{ borderBottom: idx !== karsilastirmaAramaSonucu.length - 1 ? `1px solid ${LINE}` : "none" }}>
                          <div className="px-4 pt-3 pb-1.5">
                            <span className="text-[12.5px]" style={{ fontWeight: 800, color: INK }}>{sonuc.ad}</span>{favYildiz(sonuc.ad)}
                            <span className="text-[10px] ml-1.5" style={{ color: MUTED }}>{sonuc.kayitlar.length} kayıt</span>
                          </div>
                          {sonuc.kayitlar.length >= 2 && <div className="px-3" dangerouslySetInnerHTML={{ __html: fiyatGrafigiSVG(sonuc.kayitlar) }} />}
                          <div className="pb-2">
                            {sonuc.kayitlar.map((kay, i) => (
                              <button
                                key={i}
                                onClick={() => kayittanDuzenlemeyeGit(kay)}
                                className="w-full flex items-center justify-between px-4 py-1.5"
                                style={{ background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
                              >
                                <span className="text-[11px]" style={{ color: MUTED }}>
                                  {new Date(kay.tarih).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })}
                                  {kay.marketAdi ? ` · ${kay.marketAdi}` : ""}
                                </span>
                                <span className="text-[11.5px]" style={{ fontWeight: 700, color: INK, fontFamily: "inherit" }}>
                                  {paraFmt(kay.birimFiyati)}₺/{buyukBirim(kay.birim)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6" style={{ color: MUTED }}>
                      <p className="text-[12px]">"{karsilastirmaArama}" ile eşleşen ürün bulunamadı.</p>
                    </div>
                  )
                ) : fiyatKarsilastirma.length > 0 ? (
                <div className="rounded-2xl overflow-hidden" style={{ background: CARD, boxShadow: GOLGE }}>
                  {fiyatKarsilastirma.map((k, idx) => {
                    const arttiMi = k.fark > 0.005;
                    const azaldiMi = k.fark < -0.005;
                    const renk = arttiMi ? "#D14D3C" : azaldiMi ? GREEN : MUTED;
                    const acik = acikKarsilastirma === k.ad;
                    return (
                      <div key={k.ad + idx} data-fiyat-ad={k.ad} style={{ borderBottom: idx !== fiyatKarsilastirma.length - 1 ? `1px solid ${LINE}` : "none" }}>
                        <button
                          onClick={() => setAcikKarsilastirma(acik ? null : k.ad)}
                          className="w-full flex items-center justify-between px-4 py-2.5"
                        >
                          <div className="min-w-0 flex-1 text-left">
                            <div className="text-[12px] flex items-center min-w-0" style={{ fontWeight: 700, color: INK }}><span className="truncate">{k.ad}</span>{favYildiz(k.ad)}</div>
                            <div className="text-[10px]" style={{ color: MUTED }}>
                              {paraFmt(k.onceki.birimFiyati)}₺{k.onceki.marketAdi ? ` (${k.onceki.marketAdi})` : ""} → {paraFmt(k.sonraki.birimFiyati)}₺{k.sonraki.marketAdi ? ` (${k.sonraki.marketAdi})` : ""} <span>/{buyukBirim(k.birim)}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="flex items-center gap-1" style={{ color: renk }}>
                              {arttiMi ? <TrendingUp size={13} /> : azaldiMi ? <TrendingDown size={13} /> : <MinusFlat size={13} />}
                              <span className="text-[12px]" style={{ fontWeight: 800, fontFamily: "inherit" }}>
                                {arttiMi ? "+" : ""}{paraFmt(k.yuzde)}%
                              </span>
                            </div>
                            <ChevronRight size={13} color={MUTED} style={{ transform: acik ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
                          </div>
                        </button>
                        {acik && (
                          <div className="px-4 pb-3">
                            <div dangerouslySetInnerHTML={{ __html: fiyatGrafigiSVG(k.tumKayitlar) }} />
                            <div className="text-[9px] mb-1.5" style={{ color: MUTED, fontWeight: 700 }}>TÜM GEÇMİŞ ({k.tumKayitlar.length} kayıt) — düzenlemek için birine dokun</div>
                            <div className="rounded-lg overflow-hidden" style={{ background: BG }}>
                              {k.tumKayitlar.map((kay, i) => (
                                <button
                                  key={i}
                                  onClick={() => kayittanDuzenlemeyeGit(kay)}
                                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-left"
                                  style={{ borderBottom: i !== k.tumKayitlar.length - 1 ? `1px solid ${LINE}` : "none", background: "none", border: "none", cursor: "pointer" }}
                                >
                                  <div className="min-w-0">
                                    <div className="text-[10.5px]" style={{ color: INK, fontWeight: 600 }}>
                                      {new Date(kay.tarih).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })}
                                    </div>
                                    <div className="text-[9px] truncate" style={{ color: MUTED }}>
                                      {kay.alisverisIsim}{kay.marketAdi ? ` · ${kay.marketAdi}` : ""}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px]" style={{ fontWeight: 700, color: INK, fontFamily: "inherit" }}>
                                      {paraFmt(kay.birimFiyati)}₺/{buyukBirim(kay.birim)}
                                    </span>
                                    <Pencil size={11} color={GREEN} />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                ) : null}
              </div>
            )}

            {gecmisSekme === "alisveris" && (<>
            <div onClick={ozetTikla} dangerouslySetInnerHTML={{ __html: ozetKartHTML(gecmisAlisverisler, ozetAy) }} />
            <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
              <h2 className="text-[13px]" style={{ fontWeight: 780, color: INK }}>Kayıtlı Alışverişler</h2>
              {gecmisAlisverisler.length > 0 && (
                <button onClick={excelAktar} className="rounded-[9px] px-2.5 py-1 text-[11px] whitespace-nowrap" style={{ border: `1px solid ${LINE}`, background: CARD, color: GREEN, fontWeight: 700 }}>📊 Excel'e aktar</button>
              )}
            </div>
            {gecmisAlisverisler.length > 1 && (
              <div className="flex gap-1.5 mb-2.5">
                {[
                  ["market", "Tüm marketler", filtreSecenekleri.marketler, (v) => v],
                  ["kategori", "Tüm kategoriler", tumKategoriler, (v) => v],
                  ["ay", "Tüm aylar", filtreSecenekleri.aylar, (v) => ayAdi(v)],
                ].map(([alan, bos, liste, etiket]) => (
                  <select
                    key={alan}
                    aria-label={bos}
                    value={gFiltre[alan]}
                    onChange={(e) => { setGFiltre((f) => ({ ...f, [alan]: e.target.value })); setAcikAlisveris(null); }}
                    className={`ml-filtre ${gFiltre[alan] ? "dolu" : ""}`}
                  >
                    <option value="">{bos}</option>
                    {liste.map((v) => <option key={v} value={v}>{etiket(v)}</option>)}
                  </select>
                ))}
              </div>
            )}
            {gFiltre.market && <div dangerouslySetInnerHTML={{ __html: marketHarcamaHTML(gecmisAlisverisler, gFiltre.market) }} />}
            <div className="flex items-center justify-between mb-2 px-0.5">
              <span className="text-[11px]" style={{ color: MUTED }}>
                {filtreAktif && <>{filtreliArsiv.length} sonuç · <button onClick={() => setGFiltre({ market: "", kategori: "", ay: "" })} className="text-[11px]" style={{ color: GREEN, fontWeight: 700 }}>filtreyi temizle</button></>}
              </span>
              {gecmisAlisverisler.length > 1 && (
                <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${GREEN}33` }}>
                  <button
                    onClick={() => setArsivSiralamaTuru("tarih")}
                    className="px-2 py-1 text-[9.5px]"
                    style={{ background: arsivSiralamaTuru === "tarih" ? GREEN : "#fff", color: arsivSiralamaTuru === "tarih" ? "#fff" : GREEN, fontWeight: 700 }}
                  >
                    Tarihe Göre
                  </button>
                  <button
                    onClick={() => setArsivSiralamaTuru("az")}
                    className="px-2 py-1 text-[9.5px]"
                    style={{ background: arsivSiralamaTuru === "az" ? GREEN : "#fff", color: arsivSiralamaTuru === "az" ? "#fff" : GREEN, fontWeight: 700 }}
                  >
                    A-Z
                  </button>
                </div>
              )}
            </div>
            {gecmisAlisverisler.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center">
                <History size={26} color={MUTED} strokeWidth={1.5} />
                <p className="text-[12.5px] mt-2" style={{ color: MUTED }}>Henüz kaydedilmiş alışveriş yok.<br/>Liste sekmesinde "Alışverişi Bitir ve Kaydet" ile başla.</p>
              </div>
            ) : filtreliArsiv.length === 0 ? (
              <div className="ml-bos"><b>Eşleşen alışveriş yok</b>Filtreyi değiştir ya da temizle.</div>
            ) : (
              <div className="rounded-2xl overflow-hidden mb-6" style={{ background: CARD, boxShadow: GOLGE }}>
                {filtreliArsiv.map((a, idx) => {
                  const acik = acikAlisveris === a.id;
                  const trToplam = a.urunler.reduce((acc, u) => acc + u.satirToplami, 0);
                  return (
                    <div key={a.id} id={`arsiv-kayit-${a.id}`} style={{ borderBottom: idx !== filtreliArsiv.length - 1 ? `1px solid ${LINE}` : "none" }}>
                      <div className="w-full flex items-center justify-between px-4 py-3">
                        {arsivIsimDuzenle === a.id ? (
                          // Düzenleme kutusu bir butonun içinde olmamalı (bazı tarayıcılarda yazılamıyor / boşluk tuşu butonu tetikliyor)
                          <div className="text-left min-w-0 flex-1">
                            <input
                              autoFocus
                              defaultValue={a.isim}
                              enterKeyHint="done"
                              onBlur={(e) => { arsivIsimGuncelle(a.id, e.target.value); setArsivIsimDuzenle(null); }}
                              onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                              className="text-[12.5px] w-full outline-none rounded-lg px-2 py-1"
                              style={{ fontWeight: 700, color: INK, background: BG }}
                            />
                            <div className="text-[10px]" style={{ color: MUTED }}>
                              {a.urunler.length} kalem
                              {a.kategori && ` · ${a.kategori}`}
                            </div>
                          </div>
                        ) : (
                          <button onClick={() => setAcikAlisveris(acik ? null : a.id)} className="text-left min-w-0 flex-1">
                            <div className="text-[12.5px] truncate" style={{ fontWeight: 700, color: INK }}>{a.isim}</div>
                            <div className="text-[10px]" style={{ color: MUTED }}>
                              {a.urunler.length} kalem
                              {a.kategori && ` · ${a.kategori}`}
                            </div>
                          </button>
                        )}
                        <div className="flex items-center gap-2 shrink-0">
                          {acik && arsivIsimDuzenle !== a.id && (
                            <button onClick={(e) => { e.stopPropagation(); setArsivIsimDuzenle(a.id); }} aria-label="İsmi düzenle">
                              <Pencil size={12} color={GREEN} />
                            </button>
                          )}
                          <span className="text-[13px]" style={{ fontWeight: 800, color: INK, fontFamily: "inherit" }}>{paraFmt(trToplam)}₺</span>
                          <button onClick={() => setAcikAlisveris(acik ? null : a.id)} aria-label="Aç/Kapat">
                            <ChevronRight size={14} color={MUTED} style={{ transform: acik ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
                          </button>
                        </div>
                      </div>
                      {acik && (
                        <div className="px-4 pb-3">
                          <div className="flex items-center gap-1.5 flex-wrap pb-2 mb-1" style={{ borderBottom: `1px solid ${LINE}` }}>
                            <span className="text-[9px]" style={{ color: MUTED, fontWeight: 600 }}>KATEGORİ:</span>
                            {["Tümü", ...tumKategoriler].filter((k) => k !== "Tümü").map((k) => (
                              <button
                                key={k}
                                onClick={() => arsivKategoriGuncelle(a.id, k)}
                                className="px-2 py-0.5 rounded-full text-[9.5px]"
                                style={{ background: (a.kategori || "Market") === k ? GREEN : BG, color: (a.kategori || "Market") === k ? "#fff" : INK, fontWeight: 700 }}
                              >
                                {k}
                              </button>
                            ))}
                          </div>
                          {(() => {
                            const buAlisverisBaska = {};
                            a.urunler.forEach((u) => {
                              if ((u.baskasiAdet || 0) > 0) {
                                const kisi = (u.kimIcin || "").trim() || "İsim belirtilmedi";
                                if (!buAlisverisBaska[kisi]) buAlisverisBaska[kisi] = 0;
                                buAlisverisBaska[kisi] += u.fiyat * u.baskasiAdet;
                              }
                            });
                            const girdiler = Object.entries(buAlisverisBaska);
                            if (girdiler.length === 0) return null;
                            return (
                              <div className="rounded-lg p-2 mb-2" style={{ background: `${PURPLE}0A` }}>
                                <div className="text-[9px] mb-1" style={{ color: PURPLE, fontWeight: 700 }}>BU ALIŞVERİŞTE BAŞKASI İÇİN</div>
                                {girdiler.map(([kisi, tutar]) => (
                                  <div key={kisi} className="flex items-center justify-between">
                                    <span className="text-[10.5px]" style={{ color: INK }}>{kisi}</span>
                                    <span className="text-[10.5px]" style={{ color: PURPLE, fontWeight: 700, fontFamily: "inherit" }}>{paraFmt(tutar)}₺</span>
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                          <div dangerouslySetInnerHTML={{ __html: alisverisDagilimHTML(a) }} />
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[9px]" style={{ color: MUTED, fontWeight: 600 }}>ÜRÜNLER</span>
                            <button
                              onClick={() => setIcerikSiralamaAZ((prev) => ({ ...prev, [a.id]: !prev[a.id] }))}
                              className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px]"
                              style={{ background: icerikSiralamaAZ[a.id] ? GREEN : BG, color: icerikSiralamaAZ[a.id] ? "#fff" : GREEN, fontWeight: 700 }}
                            >
                              <ArrowDownAZ size={10} /> A-Z
                            </button>
                          </div>
                          {(icerikSiralamaAZ[a.id] ? [...a.urunler].sort((x, y) => x.ad.localeCompare(y.ad, "tr")) : a.urunler).map((u) => {
                            const dzn = arsivDraft && arsivDraft.arsivId === a.id && arsivDraft.urunId === u.id;
                            return (
                              <div key={u.id} className="py-1.5" style={{ borderTop: `1px solid ${LINE}` }}>
                                {dzn ? (
                                  <div className="rounded-xl p-2.5 my-1" style={{ background: `${CORAL}0C` }}>
                                    {arsivAdAlani(false)}
                                    {renderArsivFiyatAlanlari()}
                                    <div className="flex items-center gap-1.5 mt-1.5">
                                      <span className="text-[10px] shrink-0" style={{ color: MUTED }}>Başkası için:</span>
                                      <button
                                        onClick={() => setArsivDraft((p) => ({ ...p, baskasiAdet: Math.max(0, (Number(p.baskasiAdet) || 0) - 1) }))}
                                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                        style={{ background: CARD, color: INK }}
                                      >
                                        <Minus size={10} />
                                      </button>
                                      <span className="text-[11px] w-4 text-center shrink-0" style={{ fontWeight: 700, color: PURPLE, fontFamily: "inherit" }}>
                                        {arsivDraft.baskasiAdet || 0}
                                      </span>
                                      <button
                                        onClick={() => setArsivDraft((p) => ({ ...p, baskasiAdet: Math.min(kacTaneOku(p.kacTane), (Number(p.baskasiAdet) || 0) + 1) }))}
                                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                        style={{ background: PURPLE, color: "#fff" }}
                                      >
                                        <Plus size={10} />
                                      </button>
                                      {arsivDraft.baskasiAdet > 0 && (
                                        <input
                                          value={arsivDraft.kimIcin}
                                          onChange={(e) => setArsivDraft((p) => ({ ...p, kimIcin: e.target.value }))}
                                          placeholder="kimin için?"
                                          className="flex-1 min-w-0 text-[10.5px] rounded-lg px-2 py-1 outline-none"
                                          style={{ background: CARD, color: PURPLE }}
                                        />
                                      )}
                                    </div>
                                    <div className="flex gap-2 mt-2">
                                      <button onClick={arsivDraftIptal} className="flex-1 py-1.5 rounded-lg text-[11px]" style={{ background: CARD, color: MUTED, fontWeight: 700 }}>Vazgeç</button>
                                      <button onClick={arsivDraftKaydet} className="flex-1 py-1.5 rounded-lg text-[11px]" style={{ background: CORAL, color: "#fff", fontWeight: 700 }}>Kaydet</button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-start justify-between">
                                    <div className="min-w-0 pr-2">
                                      <div className="text-[11px] truncate flex items-center gap-1" style={{ color: u.baskasiAdet > 0 ? PURPLE : INK, fontWeight: 600 }}>
                                        {u.ad}
                                        {u.baskasiAdet > 0 && (
                                          <span className="text-[8.5px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${PURPLE}18`, color: PURPLE, fontWeight: 700 }}>
                                            {u.kimIcin ? `${u.kimIcin} için` : "başkası için"}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[9.5px]" style={{ color: MUTED }}>
                                        {urunAltBilgi(u)}
                                        {u.marketAdi ? ` · ${u.marketAdi}` : ""}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 mt-0.5">
                                      <span className="text-[10.5px] flex flex-col items-end" style={{ color: MUTED, fontFamily: "inherit" }}>{paraFmt(u.satirToplami)}₺<AdetCarpim u={u} zemin={`${CORAL}18`} renk={CORAL} /></span>
                                      <button onClick={() => arsivDuzenlemeyeBasla(a.id, u)} aria-label="Düzenle"><Pencil size={11} color={GREEN} /></button>
                                      <button onClick={() => arsivUrunSil(a.id, u.id)} aria-label="Sil"><Trash2 size={12} color={MUTED} /></button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {arsivDraft && arsivDraft.arsivId === a.id && arsivDraft.urunId === null ? (
                            <div className="rounded-xl p-2.5 my-1" style={{ background: `${GREEN}0C` }}>
                              {arsivAdAlani(true)}
                              {renderArsivFiyatAlanlari()}
                              <div className="flex items-center gap-1.5 mt-1.5">
                                <span className="text-[10px] shrink-0" style={{ color: MUTED }}>Başkası için:</span>
                                <button
                                  onClick={() => setArsivDraft((p) => ({ ...p, baskasiAdet: Math.max(0, (Number(p.baskasiAdet) || 0) - 1) }))}
                                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                  style={{ background: CARD, color: INK }}
                                >
                                  <Minus size={10} />
                                </button>
                                <span className="text-[11px] w-4 text-center shrink-0" style={{ fontWeight: 700, color: PURPLE, fontFamily: "inherit" }}>
                                  {arsivDraft.baskasiAdet || 0}
                                </span>
                                <button
                                  onClick={() => setArsivDraft((p) => ({ ...p, baskasiAdet: Math.min(kacTaneOku(p.kacTane), (Number(p.baskasiAdet) || 0) + 1) }))}
                                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                  style={{ background: PURPLE, color: "#fff" }}
                                >
                                  <Plus size={10} />
                                </button>
                                {arsivDraft.baskasiAdet > 0 && (
                                  <input
                                    value={arsivDraft.kimIcin}
                                    onChange={(e) => setArsivDraft((p) => ({ ...p, kimIcin: e.target.value }))}
                                    placeholder="kimin için?"
                                    className="flex-1 min-w-0 text-[10.5px] rounded-lg px-2 py-1 outline-none"
                                    style={{ background: CARD, color: PURPLE }}
                                  />
                                )}
                              </div>
                              <div className="flex gap-2 mt-2">
                                <button onClick={arsivDraftIptal} className="flex-1 py-1.5 rounded-lg text-[11px]" style={{ background: CARD, color: MUTED, fontWeight: 700 }}>Vazgeç</button>
                                <button onClick={arsivDraftKaydet} className="flex-1 py-1.5 rounded-lg text-[11px]" style={{ background: GREEN, color: "#fff", fontWeight: 700 }}>Listeye Ekle</button>
                              </div>
                            </div>
                          ) : (
                            <button
                              onClick={() => arsivYeniUrunBaslat(a.id)}
                              className="w-full flex items-center justify-center gap-1 py-2 mt-1.5 rounded-lg text-[11px]"
                              style={{ background: `${GREEN}0F`, color: GREEN, fontWeight: 700 }}
                            >
                              <Plus size={12} /> Bu Alışverişe Ürün Ekle
                            </button>
                          )}

                          <button
                            onClick={() => tekrarAl(a)}
                            className="w-full flex items-center justify-center gap-1 py-2 mt-1.5 rounded-lg text-[11.5px]"
                            style={{ background: CARD, color: INK, border: `1px solid ${LINE}`, fontWeight: 700 }}
                          >
                            ↺ Bu ürünleri listeye tekrar ekle
                          </button>
                          <button onClick={() => alisverisiSil(a.id)} className="text-[10px] mt-2" style={{ color: "#D14D3C", fontWeight: 600 }}>
                            Bu kaydı tamamen sil
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </>)}
          </div>
        )}

        {mod === "favori" && (
          <div className="mx-4 mb-4 fav-sayfa">
            <div className="relative mb-2">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
              <input
                type="search"
                value={favArama}
                onChange={(e) => setFavArama(e.target.value)}
                placeholder="Ürün ara ve ★ ile favoriye ekle"
                autoComplete="off"
                className="w-full text-[13px] rounded-xl outline-none"
                style={{ padding: "10px 34px 10px 34px", background: CARD, color: INK, boxShadow: GOLGE }}
              />
              {favArama && (
                <button onClick={() => setFavArama("")} aria-label="Aramayı temizle" className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center" style={{ color: MUTED }}>
                  <X size={14} />
                </button>
              )}
            </div>
            <div
              onClick={favTikla}
              onKeyDown={favTus}
              dangerouslySetInnerHTML={{ __html: favSayfaHTML({ favoriler, arsiv: gecmisAlisverisler, urunler, kayitlar: Object.values(tumUrunKayitlari), arama: favArama, sirala: favSirala, grupla: favGrupla, acikKey: favAcik }) }}
            />
          </div>
        )}

        {mod === "puan" && (
          <div className="mx-4">
            {/* Bu ayki gerçek alışverişlere göre sonuç */}
            {kkSonuclar.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2 px-0.5">
                  <h2 className="text-[12.5px]" style={{ fontWeight: 800, color: INK }}>Bu Ay Kazanacağın Puan</h2>
                  <span className="text-[9.5px]" style={{ color: MUTED }}>{ayIslemleri.length} alışveriş</span>
                </div>
                <div className="rounded-2xl overflow-hidden" style={{ background: CARD, boxShadow: GOLGE }}>
                  {kkSonuclar.map((k, idx) => (
                    <div key={k.id} className="flex items-center justify-between px-4 py-3" style={{ borderBottom: idx !== kkSonuclar.length - 1 ? `1px solid ${LINE}` : "none", background: idx === 0 && k.kazanilan > 0 ? `${GREEN}0A` : "transparent" }}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[12.5px] truncate" style={{ fontWeight: 700, color: INK }}>{k.banka}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${PURPLE}18`, color: PURPLE, fontWeight: 700 }}>{k.kanal}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${GREEN}18`, color: GREEN, fontWeight: 700 }}>{k.kategori || "Tümü"}</span>
                          {idx === 0 && k.kazanilan > 0 && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${GREEN}18`, color: GREEN, fontWeight: 700 }}>en iyi</span>
                          )}
                        </div>
                        <div className="text-[10px] mt-0.5" style={{ color: MUTED }}>
                          {kuralTipiBul(k.kural).ad} · Her {paraFmt(k.esik)}₺'ye {paraFmt(k.puan)}₺ {k.tavan ? `· tavan ${paraFmt(k.tavan)}₺` : ""}
                          {k.tavanaTakildi && " · tavana takıldı"}
                        </div>
                      </div>
                      <span className="text-[15px] shrink-0" style={{ fontWeight: 800, color: k.kazanilan > 0 ? GREEN : MUTED, fontFamily: "inherit" }}>{paraFmt(k.kazanilan)}₺</span>
                    </div>
                  ))}
                </div>
                <p className="text-[9.5px] mt-1.5 px-1" style={{ color: MUTED }}>
                  Bu ay kaydettiğin alışverişler + şu an açık olan liste kullanılıyor. Her kampanyanın kuralına göre (gün içi toplam / her çekim / günde ilk) ayrı ayrı hesaplanıyor.
                </p>
              </div>
            )}

            {/* Tek işlem simülatörü */}
            <details className="mb-4">
              <summary className="text-[11px] px-0.5" style={{ color: GREEN, fontWeight: 700, cursor: "pointer" }}>Tek işlem dene (hızlı simülasyon)</summary>
              <div className="rounded-2xl p-4 mt-2" style={{ background: CARD, boxShadow: GOLGE }}>
                <label className="text-[10px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>DENENECEK TUTAR (₺)</label>
                <input
                  value={kkHesapTutari}
                  onChange={(e) => setKkHesapTutari(e.target.value)}
                  placeholder={`Boş bırakırsan şu anki liste toplamı: ${paraFmt(toplam)}₺`}
                  inputMode="decimal"
                  className="w-full text-[15px] py-2 px-3 rounded-xl outline-none mt-1"
                  style={{ background: BG, color: INK, fontFamily: "inherit" }}
                />
                {kkSimulasyon.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {kkSimulasyon.map((k) => (
                      <div key={k.id} className="flex items-center justify-between">
                        <span className="text-[11px]" style={{ color: INK }}>{k.banka} <span style={{ color: MUTED }}>({k.kanal})</span></span>
                        <span className="text-[12px]" style={{ fontWeight: 700, color: k.kazanilan > 0 ? GREEN : MUTED, fontFamily: "inherit" }}>{paraFmt(k.kazanilan)}₺</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[9px] mt-2" style={{ color: MUTED }}>Bu, tek bir alışverişte bu tutarı harcarsan ne kazanacağını gösterir — "günde ilk" kuralında tutar eşiği geçiyorsa tek seferlik puanı, diğerlerinde eşik başına puanı gösterir.</p>
              </div>
            </details>

            {/* Kampanya ekleme formu */}
            <h2 className="text-[12.5px] mb-2 px-0.5" style={{ fontWeight: 800, color: INK }}>
              {kkDuzenleId ? "Kampanyayı Düzenle" : "Yeni Kampanya Ekle"}
            </h2>
            <div className="rounded-2xl p-4 mb-4" style={{ background: CARD, boxShadow: GOLGE }}>
              <input
                value={kkBanka}
                onChange={(e) => setKkBanka(e.target.value)}
                placeholder="Banka adı (örn. Vakıfbank)"
                className="w-full text-[13px] py-2 px-3 rounded-xl outline-none mb-2"
                style={{ background: BG, color: INK }}
              />
              <div className="flex gap-1.5 mb-2">
                {["Fiziki", "QR", "NFC"].map((k) => (
                  <button
                    key={k}
                    onClick={() => setKkKanal(k)}
                    className="flex-1 py-1.5 rounded-lg text-[11px]"
                    style={{ background: kkKanal === k ? PURPLE : BG, color: kkKanal === k ? "#fff" : INK, fontWeight: 700 }}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <label className="text-[9px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>KATEGORİ (hangi tür alışverişte geçerli)</label>
              <div className="flex flex-wrap gap-1.5 mt-1 mb-2">
                {["Tümü", ...tumKategoriler].map((k) => (
                  <button
                    key={k}
                    onClick={() => setKkKategori(k)}
                    className="px-2.5 py-1 rounded-full text-[10.5px]"
                    style={{ background: kkKategori === k ? PURPLE : BG, color: kkKategori === k ? "#fff" : INK, fontWeight: 700 }}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <input
                value={kkKategori}
                onChange={(e) => setKkKategori(e.target.value)}
                placeholder="ya da yeni bir kategori yaz"
                className="w-full text-[11px] py-1.5 px-3 rounded-lg outline-none mb-2"
                style={{ background: BG, color: INK }}
              />
              <div className="flex items-center justify-between pl-1 mb-1">
                <label className="text-[9px]" style={{ color: MUTED, fontWeight: 600 }}>KOŞUL TİPİ</label>
                <button onClick={() => setKtAcik((v) => !v)} className="flex items-center gap-1 text-[9.5px]" style={{ color: GREEN, fontWeight: 700 }}>
                  <Layers size={10} /> {ktAcik ? "gizle" : "yönet"}
                </button>
              </div>
              <div className="space-y-1.5 mb-2">
                {kuralTipleri.map((kt) => {
                  const y = YONTEM_SECENEKLERI.find((y) => y.yontem === kt.yontem) || YONTEM_SECENEKLERI[1];
                  return (
                    <button
                      key={kt.id}
                      onClick={() => setKkKural(kt.id)}
                      className="w-full text-left rounded-lg px-2.5 py-1.5"
                      style={{ background: kkKural === kt.id ? `${PURPLE}12` : BG, border: kkKural === kt.id ? `1px solid ${PURPLE}55` : "1px solid transparent" }}
                    >
                      <div className="text-[11px]" style={{ fontWeight: 700, color: kkKural === kt.id ? PURPLE : INK }}>{kt.ad}</div>
                      <div className="text-[9.5px]" style={{ color: MUTED }}>{y.aciklama}</div>
                    </button>
                  );
                })}
              </div>

              {ktAcik && (
                <div className="rounded-xl p-3 mb-2" style={{ background: `${GREEN}0A`, border: `1px solid ${GREEN}30` }}>
                  <div className="text-[10.5px] mb-2" style={{ fontWeight: 700, color: INK }}>
                    {ktDuzenleId ? "Koşul Tipini Düzenle" : "Yeni Koşul Tipi Ekle"}
                  </div>
                  <input
                    value={ktAd}
                    onChange={(e) => setKtAd(e.target.value)}
                    placeholder="Ad (örn. Haftalık Toplam)"
                    className="w-full text-[12px] py-1.5 px-2.5 rounded-lg outline-none mb-1.5"
                    style={{ background: CARD, color: INK }}
                  />
                  <label className="text-[9px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>HANGİ HESAPLAMA YÖNTEMİYLE ÇALIŞSIN?</label>
                  <div className="space-y-1 mt-1 mb-2">
                    {YONTEM_SECENEKLERI.map((y) => (
                      <button
                        key={y.yontem}
                        onClick={() => setKtYontem(y.yontem)}
                        className="w-full text-left rounded-lg px-2 py-1"
                        style={{ background: ktYontem === y.yontem ? CARD : "transparent", border: `1px solid ${ktYontem === y.yontem ? GREEN : "transparent"}` }}
                      >
                        <div className="text-[10.5px]" style={{ fontWeight: 700, color: ktYontem === y.yontem ? GREEN : INK }}>{y.ad}</div>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    {ktDuzenleId && (
                      <button onClick={ktFormTemizle} className="flex-1 py-1.5 rounded-lg text-[10.5px]" style={{ background: CARD, color: MUTED, fontWeight: 700 }}>Vazgeç</button>
                    )}
                    <button onClick={ktKaydet} disabled={!ktAd.trim()} className="flex-1 py-1.5 rounded-lg text-[10.5px]" style={{ background: ktAd.trim() ? GREEN : PASIF, color: "#fff", fontWeight: 700 }}>
                      {ktDuzenleId ? "Kaydet" : "+ Ekle"}
                    </button>
                  </div>

                  {kuralTipleri.length > 0 && (
                    <div className="mt-2.5 pt-2.5" style={{ borderTop: `1px dashed ${GREEN}30` }}>
                      {kuralTipleri.map((kt) => (
                        <div key={kt.id} className="flex items-center justify-between py-1">
                          <span className="text-[10.5px]" style={{ color: INK }}>{kt.ad}</span>
                          <div className="flex items-center gap-2">
                            <button onClick={() => ktDuzenle(kt)} aria-label="Düzenle"><Pencil size={11} color={GREEN} /></button>
                            <button onClick={() => ktSil(kt.id)} aria-label="Sil"><Trash2 size={12} color={MUTED} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="text-[9px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>EŞİK (₺)</label>
                  <input
                    value={kkEsik}
                    onChange={(e) => setKkEsik(e.target.value)}
                    placeholder="750"
                    inputMode="decimal"
                    className="w-full text-[12px] py-1.5 px-2 rounded-lg outline-none mt-0.5"
                    style={{ background: BG, color: INK, fontFamily: "inherit" }}
                  />
                </div>
                <div>
                  <label className="text-[9px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>PUAN (₺)</label>
                  <input
                    value={kkPuan}
                    onChange={(e) => setKkPuan(e.target.value)}
                    placeholder="25"
                    inputMode="decimal"
                    className="w-full text-[12px] py-1.5 px-2 rounded-lg outline-none mt-0.5"
                    style={{ background: BG, color: INK, fontFamily: "inherit" }}
                  />
                </div>
                <div>
                  <label className="text-[9px] pl-1" style={{ color: MUTED, fontWeight: 600 }}>TAVAN (₺)</label>
                  <input
                    value={kkTavan}
                    onChange={(e) => setKkTavan(e.target.value)}
                    placeholder="250"
                    inputMode="decimal"
                    className="w-full text-[12px] py-1.5 px-2 rounded-lg outline-none mt-0.5"
                    style={{ background: BG, color: INK, fontFamily: "inherit" }}
                  />
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                {kkDuzenleId && (
                  <button onClick={kkFormTemizle} className="flex-1 py-2.5 rounded-xl text-[12px]" style={{ background: BG, color: MUTED, fontWeight: 700 }}>Vazgeç</button>
                )}
                <button
                  onClick={kkKaydet}
                  disabled={!kkBanka.trim() || !kkEsik || !kkPuan}
                  className="flex-1 py-2.5 rounded-xl text-[12px]"
                  style={{ background: kkBanka.trim() && kkEsik && kkPuan ? PURPLE : PASIF, color: "#fff", fontWeight: 700 }}
                >
                  {kkDuzenleId ? "Kaydet" : "+ Kampanya Ekle"}
                </button>
              </div>
            </div>

            {/* Kayıtlı kampanyalar */}
            {kartKampanyalari.length > 0 ? (
              <div className="rounded-2xl overflow-hidden mb-6" style={{ background: CARD, boxShadow: GOLGE }}>
                {kartKampanyalari.map((k, idx) => (
                  <div key={k.id} className="flex items-center justify-between px-4 py-2.5" style={{ borderBottom: idx !== kartKampanyalari.length - 1 ? `1px solid ${LINE}` : "none" }}>
                    <div className="min-w-0">
                      <div className="text-[12px] truncate flex items-center gap-1.5" style={{ fontWeight: 700, color: INK }}>
                        {k.banka}
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${PURPLE}18`, color: PURPLE, fontWeight: 700 }}>{k.kanal}</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: `${GREEN}18`, color: GREEN, fontWeight: 700 }}>{k.kategori || "Tümü"}</span>
                      </div>
                      <div className="text-[10px]" style={{ color: MUTED }}>
                        {paraFmt(k.esik)}₺ → {paraFmt(k.puan)}₺ {k.tavan ? `(tavan ${paraFmt(k.tavan)}₺)` : "(tavansız)"} · {kuralTipiBul(k.kural).ad}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => kkDuzenle(k)} aria-label="Düzenle"><Pencil size={13} color={GREEN} /></button>
                      <button onClick={() => kkSil(k.id)} aria-label="Sil"><Trash2 size={14} color={INK} /></button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 mb-4" style={{ color: MUTED }}>
                <p className="text-[12px]">Henüz kampanya eklemedin.<br />Ay başında bankaların o ayki kampanyalarını buraya gir.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Alt kısım: toplam çubuğu (Liste) + gezinme çubuğu */}
      <div ref={altBarRef} className="fixed bottom-0 left-0 right-0 flex flex-col items-center pointer-events-none" style={{ zIndex: 40 }}>
        {mod === "liste" && urunler.length > 0 && (
          <div className="pointer-events-auto mb-2 rounded-2xl px-3.5 py-2.5" style={{ width: "calc(100% - 20px)", maxWidth: 420, background: DOLGU, boxShadow: "0 10px 24px -10px rgba(22,36,28,0.55)" }}>
            {toplamBaskasi > 0 && (
              <div className="flex items-center justify-between mb-1.5 pb-1.5" style={{ borderBottom: "1px solid #ffffff1F" }}>
                <div className="flex items-center gap-1.5">
                  <User size={12} color="#B9A8FF" />
                  <span className="text-[10.5px]" style={{ color: "#ffffffb0", fontWeight: 600 }}>
                    Başkası için ({baskasiBirimSayisi} adet)
                  </span>
                </div>
                <span className="text-[12px]" style={{ fontWeight: 700, color: "#B9A8FF" }}>{paraFmt(toplamBaskasi)}₺</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2.5">
              <div>
                <div className="text-[9.5px] uppercase" style={{ color: "#ffffff8C", fontWeight: 650, letterSpacing: "0.04em" }}>Toplam · {urunler.length} kalem</div>
                <div className="text-[19px] leading-tight" style={{ fontWeight: 800, color: "#fff", letterSpacing: "-0.01em" }}>{paraFmt(toplam)}₺</div>
                {toplamBaskasi > 0 && (
                  <div className="text-[10px]" style={{ color: "#ffffff80" }}>Kendim: {paraFmt(toplam - toplamBaskasi)}₺</div>
                )}
              </div>
              <button
                onClick={() => { kaydetPaneliniAc(); setTimeout(() => { try { document.getElementById("kaydet-karti")?.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }, 40); }}
                className="rounded-[11px] px-3 py-2.5 text-[11.5px] whitespace-nowrap"
                style={{ background: "#ffffff1F", color: "#fff", fontWeight: 700 }}
              >
                Alışverişi bitir
              </button>
            </div>
          </div>
        )}
        <nav
          className="pointer-events-auto w-full grid items-center"
          style={{ maxWidth: 440, gridTemplateColumns: "1fr 1fr 64px 1fr 1fr", height: "calc(58px + env(safe-area-inset-bottom, 0px))", padding: "0 10px env(safe-area-inset-bottom, 0px)", background: NAV_ZEMIN, backdropFilter: "saturate(1.6) blur(16px)", WebkitBackdropFilter: "saturate(1.6) blur(16px)", borderTop: `1px solid ${LINE}` }}
        >
          {[
            { k: "liste", ad: "Liste", I: List, sayi: urunler.length },
            { k: "gecmis", ad: "Geçmiş", I: History },
            null,
            { k: "favori", ad: "Favoriler", I: Star },
            { k: "puan", ad: "Puan", I: CreditCard },
          ].map((n) => n === null ? (
            <button
              key="ekle"
              onClick={formAc}
              aria-label="Ürün ekle"
              className="justify-self-center flex items-center justify-center"
              style={{ width: 48, height: 48, borderRadius: 16, background: GREEN, color: "#fff", transform: "translateY(-10px)", boxShadow: "0 6px 16px -6px rgba(31,122,92,0.7)" }}
            >
              <Plus size={24} strokeWidth={2.5} />
            </button>
          ) : (
            <button
              key={n.k}
              onClick={() => { const ayni = mod === n.k; setMod(n.k); try { window.scrollTo({ top: 0, behavior: ayni ? "smooth" : "auto" }); } catch (e) {} }}
              aria-label={n.ad}
              className="h-full flex flex-col items-center justify-center gap-[3px] relative"
              style={{ color: mod === n.k ? INK : FAINT, fontSize: 10, fontWeight: 650 }}
            >
              <n.I size={21} strokeWidth={2} />
              <span>{n.ad}</span>
              {n.sayi > 0 && (
                <span className="absolute flex items-center justify-center" style={{ top: 7, left: "calc(50% + 6px)", minWidth: 15, height: 15, padding: "0 4px", borderRadius: 999, background: CORAL, color: "#fff", fontSize: 9, fontWeight: 800 }}>{n.sayi}</span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Ürün ekleme / düzenleme penceresi — alttan açılır */}
      {hesapAcik && hesapR && (
        <div className="fixed inset-0" style={{ zIndex: 61 }}>
          <div className="ml-perde absolute inset-0" style={{ background: "rgba(22,36,28,0.38)" }} onClick={() => setHesapAcik(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hangisi ucuz?"
            className="ml-panel hesap-panel absolute left-0 right-0 bottom-0 mx-auto"
            style={{ maxWidth: 440, maxHeight: "calc(100% - 24px - env(safe-area-inset-top, 0px))", overflowY: "auto", overscrollBehavior: "contain", background: CARD, borderRadius: "22px 22px 0 0", padding: "6px 16px calc(16px + env(safe-area-inset-bottom, 0px))", boxShadow: "0 -12px 40px -12px rgba(22,36,28,0.35)", color: INK }}
          >
            <div className="mx-auto mt-1 mb-2.5" style={{ width: 36, height: 4, borderRadius: 99, background: "#D6DBD6" }} />
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[16px]" style={{ fontWeight: 780, letterSpacing: "-0.01em" }}>⚖️ Hangisi ucuz?</h3>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setHesap(HESAP_BOS())} className="rounded-full px-2.5 py-1.5 text-[11px]" style={{ color: INK, background: SOFT, fontWeight: 650 }}>Temizle</button>
                <button onClick={() => setHesapAcik(false)} aria-label="Kapat" className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: SOFT, color: MUTED }}><X size={15} /></button>
              </div>
            </div>
            <p className="hesap-aciklama">Raftaki ürünlerin fiyatını ve miktarını yaz; kg, litre ya da adet başına hangisinin ucuz olduğunu hemen göreyim.</p>
            <input
              value={hesap.ad}
              onChange={(e) => setHesap((h) => ({ ...h, ad: e.target.value }))}
              list="ml-hesap-urunler"
              placeholder="Ürün adı (isteğe bağlı: geçmiş fiyatla karşılaştırır)"
              autoComplete="off"
              className="ml-input mb-2.5"
              style={{ fontSize: 14 }}
            />
            <datalist id="ml-hesap-urunler">{Object.values(urunFiyatGruplari).map((k) => <option key={k[k.length - 1].ad} value={k[k.length - 1].ad} />)}</datalist>
            <div className="hesap-secenekler">
              {hesap.secenekler.map((x, i) => (
                <div className="hesap-kart" key={i}>
                  <div className="hesap-kart-ust">
                    <b>{"ABCD"[i]}</b>
                    {hesap.secenekler.length > 2 && <button className="hesap-sil" onClick={() => setHesap((h) => ({ ...h, secenekler: h.secenekler.filter((_, j) => j !== i) }))} aria-label="Seçeneği kaldır">✕</button>}
                  </div>
                  <label>Fiyat (₺)<input data-hesap-fiyat={i} value={x.fiyat} onChange={(e) => hesapSec(i, "fiyat", e.target.value)} inputMode="decimal" placeholder="0,00" autoFocus={i === 0} /></label>
                  <label>Miktar
                    <span className="hesap-miktar">
                      <input data-hesap-miktar={i} value={x.miktar} onChange={(e) => hesapSec(i, "miktar", e.target.value)} inputMode="decimal" placeholder={x.birim === "adet" ? "6" : x.birim === "g" || x.birim === "ml" ? "500" : "1"} />
                      <select data-hesap-birim={i} value={x.birim} onChange={(e) => hesapSec(i, "birim", e.target.value)} aria-label="Birim">
                        {["g", "kg", "ml", "L", "adet"].map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </span>
                  </label>
                  <div dangerouslySetInnerHTML={{ __html: hesapR.kartlar[i] }} />
                </div>
              ))}
            </div>
            {hesap.secenekler.length < 4 && (
              <button className="hesap-ekle" onClick={() => setHesap((h) => ({ ...h, secenekler: [...h.secenekler, { fiyat: "", miktar: "", birim: h.secenekler[h.secenekler.length - 1].birim }] }))}>+ Seçenek ekle</button>
            )}
            <div dangerouslySetInnerHTML={{ __html: hesapR.ozet }} />
          </div>
        </div>
      )}

      {formAcik && (
        <div className="fixed inset-0" style={{ zIndex: 60 }}>
          <div className="ml-perde absolute inset-0" style={{ background: "rgba(22,36,28,0.38)" }} onClick={formKapat} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? "Ürünü düzenle" : "Ürün ekle"}
            className="ml-panel absolute left-0 right-0 bottom-0 mx-auto"
            style={{ maxWidth: 440, maxHeight: "calc(100% - 24px - env(safe-area-inset-top, 0px))", overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", background: CARD, borderRadius: "22px 22px 0 0", padding: "6px 16px calc(16px + env(safe-area-inset-bottom, 0px))", boxShadow: "0 -12px 40px -12px rgba(22,36,28,0.35)" }}
          >
            <div className="mx-auto mt-1 mb-2.5" style={{ width: 36, height: 4, borderRadius: 99, background: "#D6DBD6" }} />
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-[16px]" style={{ fontWeight: 780, color: INK, letterSpacing: "-0.01em" }}>{editingId ? "Ürünü düzenle" : "Ürün ekle"}</h3>
              <div className="flex items-center gap-1.5">
                {!editingId && (
                  <button
                    onClick={() => { formKapat(); setMod("liste"); setTaramaAcik(true); try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (e) {} }}
                    className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px]"
                    style={{ color: PURPLE, background: `${PURPLE}14`, border: `1px solid ${PURPLE}40`, fontWeight: 650 }}
                  >
                    <Camera size={13} /> Fişten
                  </button>
                )}
                <button onClick={formKapat} aria-label="Kapat" className="w-[30px] h-[30px] rounded-full flex items-center justify-center" style={{ background: SOFT, color: MUTED }}>
                  <X size={15} />
                </button>
              </div>
            </div>
          {!editingId && (
            <div className="mb-2.5">
              <span className="ml-etiket">Bu alışverişin kategorisi</span>
              {kategoriDugmeleri(true)}
            </div>
          )}
          {!editingId && !ad.trim() && sikListe.length > 0 && (
            <div className="mb-2.5">
              <span className="ml-etiket">Sık aldıkların</span>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: "none" }}>
                {sikListe.map((n) => (
                  <button key={n} onClick={() => oneriSec(n)} className="shrink-0 rounded-full px-3 py-1.5 text-[12px] whitespace-nowrap" style={{ border: `1px solid ${LINE}`, background: CARD, color: INK, fontWeight: 600 }}>{n}</button>
                ))}
              </div>
            </div>
          )}
          <div className="relative mb-2.5">
            <input
              value={ad}
              onChange={(e) => { setAd(e.target.value); setOneriGoster(true); setOneriVurgu(-1); }}
              onKeyDown={(e) => oneriKlavye(e, oneriler, oneriGoster, setOneriGoster, oneriSec)}
              onFocus={() => { setOneriGoster(true); setOneriVurgu(-1); }}
              onBlur={() => setTimeout(() => setOneriGoster(false), 150)}
              placeholder="Ürün adı"
              enterKeyHint="next"
              className="ml-input"
              style={{ paddingRight: 40 }}
            />
            <button
              type="button"
              onClick={() => favToggle(ad)}
              aria-label={ad.trim() && favMi(ad) ? "Favorilerden çıkar" : "Favoriye ekle"}
              title={ad.trim() && favMi(ad) ? "Favorilerden çıkar" : "Favoriye ekle"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ color: ad.trim() && favMi(ad) ? FAV_SARI : MUTED, opacity: ad.trim() ? 1 : 0.35 }}
            >
              <Star size={20} fill={ad.trim() && favMi(ad) ? "currentColor" : "none"} strokeWidth={2} />
            </button>
            {oneriGoster && oneriler.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 rounded-xl overflow-hidden z-10" style={{ background: CARD, boxShadow: "0 8px 20px -6px rgba(22,36,28,0.25)" }}>
                {oneriler.map((n, i) => {
                  const kayit = tumUrunKayitlari[n.trim().toLocaleLowerCase("tr")];
                  return (
                    <button
                      key={n}
                      onMouseDown={() => oneriSec(n)}
                      aria-selected={i === oneriVurgu}
                      className="w-full flex items-center justify-between text-left px-3 py-2 text-[13px]"
                      style={{ color: i === oneriVurgu ? SEC_YESIL_YAZI : INK, background: i === oneriVurgu ? SEC_YESIL : "transparent", borderBottom: `1px solid ${LINE}` }}
                    >
                      <span>{n}</span>
                      {kayit && (
                        <span className="text-[10px] shrink-0 ml-2" style={{ color: MUTED, fontFamily: "inherit" }}>
                          {paraFmt(kayit.fiyat)}₺ / {miktarYaz(kayit.miktar, kayit.birim)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {fiyatIpucu && <div className="fiyat-ipucu" dangerouslySetInnerHTML={{ __html: fiyatIpucu }} />}

          <input
            value={marketAdi}
            onChange={(e) => setMarketAdi(e.target.value)}
            list="market-datalist"
            placeholder="Market / mağaza (opsiyonel)"
            className="ml-input mb-2.5"
            style={{ fontSize: 14, padding: "9px 12px" }}
          />
          <datalist id="market-datalist">
            {tumMarketAdlari.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>

          <div className="ml-segment mb-1.5">
            {[
              { key: "gram", label: "Gram ile", sub: "tavuk, meyve..." },
              { key: "litre", label: "Litre ile", sub: "akaryakıt, süt..." },
              { key: "adet", label: "Adet ile", sub: "koli, paket..." },
            ].map((b) => (
              <button
                key={b.key}
                onClick={() => fiyatSeciminiDegistir(b.key, girisModu)}
                className={birim === b.key ? "aktif" : ""}
              >
                {b.label}<small>{b.sub}</small>
              </button>
            ))}
          </div>

          <div className="ml-segment fiyat mb-3">
            {[
              { key: "toplam", label: birim === "adet" ? "Hepsine ödediğim toplamı biliyorum" : "Toplam fiyatı biliyorum" },
              { key: "birimFiyati", label: birim === "gram" ? "Kg fiyatını biliyorum" : birim === "litre" ? "Litre fiyatını biliyorum" : "Bir paketin fiyatını biliyorum" },
            ].map((m) => (
              <button
                key={m.key}
                onClick={() => fiyatSeciminiDegistir(birim, m.key)}
                className={girisModu === m.key ? "aktif" : ""}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2 mb-3">
            <div className="flex-1">
              {kgModuAktif ? (
                <>
                  <label className="ml-etiket">{birim === "litre" ? "Litre fiyatı (₺/L)" : "Kilogram fiyatı (₺/kg)"}</label>
                  <input
                    value={kgFiyati}
                    onChange={(e) => setKgFiyati(e.target.value)}
                    inputMode="decimal"
                    placeholder="0,00"
                    className="ml-input"
                    style={{ fontSize: 16, fontWeight: 650 }}
                  />
                </>
              ) : adetToplamModuAktif ? (
                <>
                  <label className="ml-etiket">{birim === "adet" ? "Hepsine ödediğin (₺)" : "Toplam fiyat (₺)"}</label>
                  <input
                    value={fiyat}
                    onChange={(e) => setFiyat(e.target.value)}
                    inputMode="decimal"
                    placeholder={birim === "adet" ? "fişteki satır tutarı" : "hepsi için ödediğin toplam"}
                    className="ml-input"
                    style={{ fontSize: 16, fontWeight: 650 }}
                  />
                </>
              ) : (
                <>
                  <label className="ml-etiket">
                    {birim === "adet" ? "Bir paketin fiyatı (₺)" : birim === "litre" ? "Ödediğin tutar (₺)" : "Fiyat (₺)"}
                  </label>
                  <input
                    value={fiyat}
                    onChange={(e) => setFiyat(e.target.value)}
                    inputMode="decimal"
                    placeholder="0,00"
                    className="ml-input"
                    style={{ fontSize: 16, fontWeight: 650 }}
                  />
                </>
              )}
            </div>
            <div className="flex-1">
              <label className="ml-etiket">
                {birim === "gram" ? "Gramaj (g)" : birim === "litre" ? "Litre (L)" : "Kolideki adet"}
              </label>
              <input
                value={miktar}
                onChange={(e) => setMiktar(e.target.value)}
                inputMode="decimal"
                placeholder={birim === "gram" ? "0" : birim === "litre" ? "ör. 25,55" : "6, 24..."}
                className="ml-input"
                style={{ fontSize: 16, fontWeight: 650 }}
              />
            </div>
          </div>
          {birim === "litre" && (
            <div className="mb-3 -mt-1">
              <label className="ml-etiket">Araç kilometresi (isteğe bağlı) <span style={{ textTransform: "none", fontWeight: 500, letterSpacing: 0 }}>yakıt tüketimi için, göstergedeki km</span></label>
              <input value={formKm} onChange={(e) => setFormKm(e.target.value)} inputMode="numeric" placeholder="ör. 84.250" className="ml-input" style={{ fontSize: 16, fontWeight: 650 }} />
            </div>
          )}

          {kgModuAktif && (
            <div className="flex items-center justify-between rounded-xl px-3 py-2 mb-3" style={{ background: `${GREEN}0F` }}>
              <span className="text-[11px]" style={{ color: GREEN, fontWeight: 600 }}>Hesaplanan toplam fiyat</span>
              <span className="text-[13.5px]" style={{ fontWeight: 700, color: fiyatNum > 0 ? GREEN : MUTED, fontFamily: "inherit" }}>
                {fiyatNum > 0 ? `${paraFmt(fiyatNum)}₺` : "—"}
              </span>
            </div>
          )}

          {adetToplamModuAktif && (
            <div className="flex items-center justify-between rounded-xl px-3 py-2 mb-3" style={{ background: `${GREEN}0F` }}>
              <div>
                <span className="text-[11px]" style={{ color: GREEN, fontWeight: 600 }}>Hesaplanan paket fiyatı</span>
                {kacTane > 1 && girilenFiyatNum > 0 && (
                  <div className="text-[9.5px]" style={{ color: MUTED }}>{paraFmt(girilenFiyatNum)}₺, {kacTane} pakete bölündü</div>
                )}
              </div>
              <span className="text-[13.5px]" style={{ fontWeight: 700, color: fiyatNum > 0 ? GREEN : MUTED, fontFamily: "inherit" }}>
                {fiyatNum > 0 ? `${paraFmt(fiyatNum)}₺ / paket` : "—"}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl pl-3 pr-2 py-1.5 mb-3" style={{ background: kacTane === 0 ? `${CORAL}15` : SOFT }}>
            <div>
              <span className="text-[12px]" style={{ color: kacTane === 0 ? CORAL : INK, fontWeight: 650 }}>Kaç tane aldın?</span>
              {kacTane === 0 && <div className="text-[9.5px]" style={{ color: CORAL }}>Almadın — sadece fiyat takibi, toplamı etkilemez</div>}
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => setKacTane((n) => Math.max(0, n - 1))} aria-label="Azalt" className="w-8 h-8 rounded-[10px] flex items-center justify-center" style={{ background: CARD, color: INK, boxShadow: "0 1px 2px rgba(22,36,28,0.08)" }}>
                <Minus size={15} />
              </button>
              <span className="text-[15px] text-center" style={{ minWidth: 22, fontWeight: 800, color: kacTane === 0 ? CORAL : INK }}>{kacTane}</span>
              <button onClick={() => setKacTane((n) => n + 1)} aria-label="Artır" className="w-8 h-8 rounded-[10px] flex items-center justify-center" style={{ background: GREEN, color: "#fff" }}>
                <Plus size={15} />
              </button>
            </div>
          </div>

          {/* Başkası için */}
          {(() => {
            const n = Math.min(formBaskasi, kacTane);
            const aktif = n > 0;
            return (
              <div className="rounded-xl pl-3 pr-2 py-1.5 mb-3" style={{ background: aktif ? `${PURPLE}14` : SOFT }}>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[12px]" style={{ color: aktif ? PURPLE : INK, fontWeight: 650 }}>👤 Başkası için</span>
                    <div className="text-[9.5px]" style={{ color: aktif ? PURPLE : MUTED }}>
                      {aktif ? `${kacTane} taneden ${n} tanesi başkası için` : "Bir kısmını başkası için aldıysan artır"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setFormBaskasi((x) => Math.max(0, Math.min(x, kacTane) - 1))} aria-label="Başkası için azalt" className="w-8 h-8 rounded-[10px] flex items-center justify-center" style={{ background: CARD, color: INK, boxShadow: "0 1px 2px rgba(22,36,28,0.08)" }}>
                      <Minus size={15} />
                    </button>
                    <span className="text-[15px] text-center" style={{ minWidth: 22, fontWeight: 800, color: aktif ? PURPLE : INK }}>{n}</span>
                    <button
                      onClick={() => {
                        if (kacTane === 0) { toastGoster("Önce kaç tane aldığını gir"); return; }
                        setFormBaskasi((x) => Math.min(kacTane, Math.min(x, kacTane) + 1));
                      }}
                      aria-label="Başkası için artır"
                      className="w-8 h-8 rounded-[10px] flex items-center justify-center"
                      style={{ background: PURPLE, color: "#fff" }}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
                {aktif && (
                  <>
                    <input
                      value={formKimIcin}
                      onChange={(e) => setFormKimIcin(e.target.value)}
                      list="ml-kimicin-liste"
                      autoComplete="off"
                      placeholder="Kimin için? (isim yaz)"
                      className="w-full mt-1.5 mb-0.5 px-2.5 py-2 rounded-[10px] text-[13px] outline-none"
                      style={{ background: CARD, color: PURPLE, border: `1px solid ${PURPLE}4D` }}
                    />
                    <datalist id="ml-kimicin-liste">
                      {gecmisKimIcinler.map((k) => <option key={k} value={k} />)}
                    </datalist>
                  </>
                )}
              </div>
            );
          })()}

          {/* Live preview */}
          <div className="rounded-xl px-3 py-2.5 mb-3" style={{ background: `${GREEN}0F` }}>
            <div className="flex items-center justify-between">
              <span className="text-[11px]" style={{ color: GREEN, fontWeight: 600 }}>
                {birim === "gram" ? "Kilogram fiyatı" : birim === "litre" ? "Litre fiyatı" : "Birim (tane) fiyatı"}
              </span>
              <span className="text-[13.5px]" style={{ fontWeight: 700, color: birimFiyati ? GREEN : MUTED, fontFamily: "inherit" }}>
                {birimFiyati ? `${paraFmt(birimFiyati)}₺ / ${buyukBirim(birim)}` : "—"}
              </span>
            </div>
            {kacTane >= 1 && satirToplami > 0 && (
              <div className="flex items-center justify-between mt-1 pt-1" style={{ borderTop: `1px dashed ${GREEN}33` }}>
                <span className="text-[11px]" style={{ color: GREEN, fontWeight: 600 }}>{kacTane} tane toplamı</span>
                <span className="text-[13.5px]" style={{ fontWeight: 700, color: GREEN, fontFamily: "inherit" }}>{paraFmt(satirToplami)}₺</span>
              </div>
            )}
          </div>

          <button
            onClick={kaydet}
            disabled={!gecerli}
            className="w-full py-3.5 rounded-xl text-[14px] flex items-center justify-center gap-1.5"
            style={{ marginTop: "auto", background: gecerli ? (editingId ? CORAL : DOLGU) : PASIF, color: "#fff", fontWeight: 750 }}
          >
            {editingId ? <><Check size={15} /> Değişikliği kaydet</> : <><Plus size={15} /> Listeye ekle</>}
          </button>
          </div>
        </div>
      )}

      {/* Geri al çubuğu */}
      <div
        role="status"
        className="fixed left-1/2 flex items-center justify-between gap-2.5"
        style={{ zIndex: 110, bottom: (altBarYuksekligi || 72) + 10, width: "calc(100% - 28px)", maxWidth: 410, padding: "10px 10px 10px 14px", borderRadius: 14, background: DOLGU, color: "#fff", boxShadow: "0 12px 28px -10px rgba(0,0,0,0.5)", transform: `translate(-50%, ${geriAl ? 0 : 12}px)`, opacity: geriAl ? 1 : 0, pointerEvents: geriAl ? "auto" : "none", transition: "opacity .2s, transform .2s" }}
      >
        <span className="text-[12.5px] truncate" style={{ fontWeight: 600 }}>{geriAl ? geriAl.mesaj : ""}</span>
        <button onClick={geriAlUygula} className="shrink-0 rounded-[10px] px-3 py-2 text-[12.5px]" style={{ background: "rgba(255,255,255,0.14)", color: "#9FE6C8", fontWeight: 800 }}>Geri al</button>
      </div>

      {/* Kısa bildirim */}
      <div
        role="status"
        className="fixed left-1/2 pointer-events-none"
        style={{ zIndex: 120, top: "calc(8px + env(safe-area-inset-top, 0px))", transform: `translate(-50%, ${toast ? 0 : -12}px)`, opacity: toast ? 1 : 0, transition: "opacity .2s, transform .2s", background: DOLGU, color: "#fff", fontSize: 12, fontWeight: 650, padding: "9px 14px", borderRadius: 999, boxShadow: "0 10px 24px -10px rgba(22,36,28,0.6)", maxWidth: "calc(100% - 32px)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {toast}
      </div>

      {/* Onay penceresi — silme gibi geri alınamayan işlemlerden önce */}
      {onay && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) onayKapat(false); }}
          className="ml-perde fixed inset-0 flex items-end justify-center"
          style={{ zIndex: 100, background: "rgba(22,36,28,0.45)", padding: "16px 16px calc(16px + env(safe-area-inset-bottom, 0px))" }}
        >
          <div className="w-full rounded-[20px] px-4 pt-4 pb-3.5" style={{ maxWidth: 400, background: CARD, boxShadow: "0 18px 40px rgba(22,36,28,0.25)" }}>
            <div className="text-[15px]" style={{ fontWeight: 800, color: INK }}>{onay.baslik || "Emin misiniz?"}</div>
            {onay.mesaj && (
              <div className="text-[12.5px] mt-1.5" style={{ color: MUTED, lineHeight: 1.45, wordBreak: "break-word" }}>{onay.mesaj}</div>
            )}
            <div className="flex gap-2 mt-4">
              <button onClick={() => onayKapat(false)} className="flex-1 py-3 rounded-xl text-[13px]" style={{ background: SOFT, color: INK, fontWeight: 750 }}>
                {onay.hayir || "Vazgeç"}
              </button>
              <button onClick={() => onayKapat(true)} className="flex-1 py-3 rounded-xl text-[13px]" style={{ background: CORAL, color: "#fff", fontWeight: 800 }}>
                {onay.evet || "Evet, sil"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Yukarı çık butonu — Liste ve Geçmiş sekmelerinde, aşağı kaydırınca görünür */}
      {(mod === "liste" || mod === "gecmis") && (
        <div
          className="fixed left-0 right-0 flex justify-center pointer-events-none"
          style={{
            zIndex: 45,
            bottom: altBarYuksekligi > 0 ? `${altBarYuksekligi + 10}px` : "calc(72px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="w-full max-w-sm flex justify-end px-4">
            <button
              onClick={yukariCik}
              aria-label="En üste çık"
              className="flex items-center justify-center"
              style={{
                width: 38, height: 38, borderRadius: 12,
                background: NAV_ZEMIN,
                border: `1px solid ${LINE}`,
                boxShadow: GOLGE,
                opacity: yukariGoster && !formAcik ? 1 : 0,
                transform: yukariGoster ? "translateY(0)" : "translateY(12px)",
                pointerEvents: yukariGoster && !formAcik ? "auto" : "none",
                transition: "opacity .2s, transform .2s",
                WebkitTapHighlightColor: "transparent",
              }}
            >
              <ArrowUp size={18} color={INK} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
