import test from 'node:test'
import assert from 'node:assert/strict'
import X from '../shared/claims/extract.cjs'
import M from '../shared/claims/model.cjs'
import L from '../shared/claims/estimate-layouts.cjs'
import {linesFromItems} from '../src/claims/document-text.mjs'
// Teksty są syntetyczne: układ jak na prawdziwych wydrukach, dane, numery i kwoty zmyślone.
const total=r=>M.sum(r.items,i=>M.itemTotal(i)),codes=r=>r.warnings.map(w=>w.code),flat=t=>t.replace(/ {2,}/g,' ')
const sane=r=>{for(const i of r.items){assert.ok(i.name&&i.source,JSON.stringify(i));assert.ok(Math.abs(i.qty*i.unit_price-i.total)<.06,JSON.stringify(i));assert.ok(M.CATEGORIES[i.category]);if(i.category==='CZESC')assert.ok(Number.isInteger(i.qty))}}

const AUDATEX=`Informacja o wysokości szkody
Nr szkody  - 9000000001
Data zdarzenia  - 03.11.2026
Wartość naprawy  -  2 098,45 zł
Robocizna blacharsko-mechaniczna  -  140,00 zł
Części zamienne, materiały drobne, koszty dodatkowe  -  1 953,00 zł
K A L K U L A C J A  N A P R A W Y  NR 9000000001
K O S Z T Y  N A P R A W Y BEZ VAT  PLN  2 620.60
  VAT 23.00 %  PLN  602.74
SYSTEM AUDATEX  STRONA  1
K A L K U L A C J A  N A P R A W Y  NR  9000000001  12.11.2026
NUMER VIN  TESTVW00000000001  NR REJ. TEST001  KOD TYPU  00 11 22
R O B O C I Z N A  BAZA CZASOWA  10 JC=1 RBG  CENA/KL  1 = 70.00  PLN/RBG
CENA/KL  2 = 70.00  PLN/RBG
CENA/KL  3 = 80.00  PLN/RBG
NR POZ. PRACY / PRACE NAPRAWCZE POJEDYNCZE SCALONE  KL  JC  OPER.
KOD CZ  CENA
11 22 33 00) LAMPA TYL P WYMIENIĆ (WYBUDOWANA)  2  2  14.00
11 33 19 00 ZDERZAK TYL WYB/WBUD  2  12  84.00
OBEJMUJE: LAMPY TYL WYB/WBUD
11 33 55 55 LISTWA WYMIENIĆ  2  0  0.00
3400  SCIANA BOCZNA P NAPRAWA  3  5*  40.00
----------------------------------------------------------------------------
L A K I E R O W A N I E (według  AZT)
KOD CZĘŚCI  OPERACJA  - 2-WARSTW-METALLIC  JC
2500  ZDERZAK T  LAK.NOW.CZ.ST.1 K1R  11
3400  SCIANA BOCZNA P  ODNOWA LAKIERU  15
MATERIAŁ LAKIERNICZY NA CZĘŚĆ
KOD CZĘŚCI  OKREŚLENIE  KOSZT.MAT.
2500  ZDERZAK T  LAK.NOW.CZ.ST.1 K1R  400.00
SYSTEM AUDATEX  STRONA  2
L A K I E R O W A N I E (według  AZT)
KOSZTY ROBOCIZNY LAKIERNICZEJ  JC  OPER.
WSPÓŁCZYNNIK  80.00 PLN/RBG  CENA
CZAS LAKIEROWANIA  26
PRZYGOTOWANIE PRACA GŁ. METAL  9
KOŃCOWA ROBOCIZNA LAKIER 10 JC/RBG :  35  280.00
KOSZTY MATERIAŁU LAKIERNICZEGO  CENA
LAKIEROWANIE NOWEJ CZĘŚCI STOPIEŃ K1R  400.00
STAŁA MATERIAŁOWA PRACA GŁ. METAL  50.00
WSPÓŁCZYNNIK ODCHYLENIA  55.00 %  202.50-
C Z Ę Ś C I  Z A M I E N N E  CENNIK STAN  : 01.11.2026 / 11
KOD CZĘŚ  OKREŚLENIE  NUMER KATALOGOWY  CENA
2500  ZDERZAK T  AB0029 953  701.81I
3200  LAMPA TYL P  1 415 693  1 251.29
K A L K U L A C J A  K O Ń C O W A  PLN  PLN
R O B O C I Z N A  BAZA CZASOWA  10 JC = 1 RBG
RAZEM KL 2  14 JC X  70.00 PLN/RBG  98.00
RAZEM KL 3  5 JC X  80.00 PLN/RBG  40.00
RAZEM ROBOCIZNA  .....................................  138.00
L A K I E R O W A N I E
KOSZTY ROBOCIZNY  280.00
KOSZTY MATERIAŁU  247.50
RAZEM LAKIEROWANIE  ......................................  527.50
C Z Ę Ś C I  Z A M I E N N E  1 953.10
NORMALIA (  2.0%)  39.06
RAZEM CZĘŚCI ZAMIENNE  .....................................  1 992.16
K O S Z T Y  N A P R A W Y BEZ VAT  ....................  2 657.66
VAT 23.00 %  611.26
K O S Z T Y  N A P R A W Y  Z  VAT  .....................  3 268.92
P O T R Ą C E N I A
UBYTEK WARTOŚCI LAKIER.  70.00-
POTRĄCENIE KOSZTÓW NAPRAWY  10.00 %  265.77-
RAZEM POTRĄCENIA WARTOŚCI BEZ VAT ...........................  335.77-
S U M A  K O Ń C O W A BEZ VAT (PO POTRĄCENIACH)............  2 321.89
VAT 23.00 %  534.03
S U M A  K O Ń C O W A  Z VAT (PO POTRĄCENIACH).............  2 855.92
OBJAŚNIENIA:
CENA -20.00 % (CZĘŚĆI ZAMIENNE)  * = WPROWADZONE PRZEZ UŻYTKOWNIKA
S T R O N A  K O N T R O L N A  NR  9000000001  12.11.2026
- MECH-BLACH.  :  70.00 PLN/RBG  70.00  PLN/RBG
- POTRĄCENIE NZS/AZT  : LE12500  25.0% =  70.00
KOD  OKREŚLENIE  NUMER KAT.  OZNACZ. DOSTAWCA  PRODUCENT  CENA  NZS
2500  ZDERZAK T  AB0029 953  PJ  HURT A  HURT A  701.81
3200  LAMPA TYL P  1 415 693  O  HURT B  PRODUCENT  1 251.29`
test('Audatex: każda pozycja raz, suma równa dokumentowi, obniżki wypisane osobno',()=>{
 const r=X.extractDocument(AUDATEX);assert.equal(r.format,'AUDATEX');sane(r);assert.equal(total(r),2657.66);assert.deepEqual(codes(r),[])
 assert.deepEqual([r.fields.claim_no.value,r.fields.event_date.value,r.fields.document_date.value,r.fields.net.value,r.fields.gross.value,r.netBefore,r.vatRate],['9000000001','2026-11-03','2026-11-12',2321.89,2855.92,2657.66,23])
 assert.deepEqual(r.items.filter(M.isLabor).map(i=>[i.category,i.name,i.qty,i.unit_price]),[['MECHANIKA','LAMPA TYL P WYMIENIĆ (WYBUDOWANA)',.2,70],['MECHANIKA','ZDERZAK TYL WYB/WBUD',1.2,70],['BLACHARSTWO','SCIANA BOCZNA P NAPRAWA',.5,80],['LAKIERNICTWO','Lakierowanie: ZDERZAK T LAK.NOW.CZ.ST.1 K1R',1.1,80],['LAKIERNICTWO','Lakierowanie: SCIANA BOCZNA P ODNOWA LAKIERU',1.5,80],['LAKIERNICTWO','Lakierowanie: przygotowanie praca gł. metal',.9,80]])
 assert.deepEqual(r.items.filter(i=>i.category==='CZESC').map(i=>[i.name,i.part_no,i.total,i.part_quality]),[['ZDERZAK T','AB0029 953',701.81,'ZAMIENNIK'],['LAMPA TYL P','1 415 693',1251.29,'OE']])
 assert.ok(r.items.some(i=>i.category==='MATERIAL'&&i.total===39.06));assert.ok(r.items.every(i=>!i.check))
 assert.deepEqual(r.reductions.map(x=>[x.percent,x.amount]),[[55,202.5],[null,70],[10,265.77],[20,null]]);assert.equal(r.reductions[1].label,'Ubytek wartości lakier')
})
test('Audatex bez odstępów między kolumnami: ceny rozstrzyga suma części',()=>{const r=X.extractDocument(flat(AUDATEX));sane(r);assert.equal(total(r),2657.66);assert.deepEqual(r.items.filter(i=>i.category==='CZESC').map(i=>i.total),[701.81,1251.29]);assert.deepEqual(codes(r),[])})
test('Audatex z jedną stawką: „70 490.00” to 7 godzin za 490 zł',()=>{
 const r=X.extractDocument(`R O B O C I Z N A BAZA CZASOWA 10 JC=1 RBG CENA = 70.00 PLN/RBG
BRAK NR CZAS DOD DO JEDNEJ OPERACJI PODSTAWOWEJ 2 14.00
44 282 2 PODLUZNICA PRZ P WYMIANA (UDOSTEPN) 70 490.00
0742 BLOTNIK PRZ P NAPRAWA 10* 70.00
C Z Ę Ś C I Z A M I E N N E CENNIK STAN : 01.02.2026 / 02
0281 ZDERZAK P 1 415 693 860.00
K A L K U L A C J A K O Ń C O W A PLN PLN
RAZEM ROBOCIZNA ............ 574.00
C Z Ę Ś C I Z A M I E N N E 860.00
RAZEM CZĘŚCI ZAMIENNE ............ 860.00
K O S Z T Y N A P R A W Y BEZ VAT ............ 1 434.00
VAT 23.00 % 329.82
K O S Z T Y N A P R A W Y Z VAT ............ 1 763.82`)
 sane(r);assert.equal(total(r),1434);assert.deepEqual(r.items.map(i=>[i.name,i.qty]),[['CZAS DOD DO JEDNEJ OPERACJI PODSTAWOWEJ',.2],['PODLUZNICA PRZ P WYMIANA (UDOSTEPN)',7],['BLOTNIK PRZ P NAPRAWA',1],['ZDERZAK P',1]]);assert.equal(r.fields.net.value,1434);assert.deepEqual(codes(r),[])
})
test('Audatex: nieczytelny wiersz nie znika, tylko dostaje oznaczenie i ostrzeżenie o sumie',()=>{const r=X.extractDocument(AUDATEX.replace('2  12  84.00','2  l2  84.00').replace('701.81I','701.8l'));assert.ok(r.items.some(i=>i.total===84&&i.check));assert.deepEqual(codes(r),['SUM'])})

const EUROTAX=`Eurotax-Kod EC  Marka, model, typ pojazdu  Rodzaj nadwozia  Błotnik tylny  K HL  NA  wgniecenie
Stawki godzinowe (netto)
110,00  110,00  120,00  110,00  110,00  110,00
Baza danych: EurotaxGlass's / AZT
Indeks na mat. lak.: 80 %
Nr zlecenia: TEST/1  Centrala  Przygot.tworzyw(Praca dodatkowa)  0.5  30,00  90,00
Kalkulacja końcowa
Testowy Klient  Robocizna  2.8  308,00  308,00
ul. Testowa 1  Lakierowanie  2.0  240,00  175,20  415,20
00-000 Miasto  Koszt naprawy (netto)  723,20
VAT (23%)  166,34
Koszt naprawy (brutto)  889,54
Wykładziny bagażnika  KD  2  220,00
Błotnik tylny  K HL  NA  0.8  88,00
Zderzak przedni  a-d  K3  1.5  145,20  325,20`
test('Eurotax: „2 220,00” to dwie godziny, a nie 2 220 zł',()=>{for(const text of [EUROTAX,flat(EUROTAX)]){const r=X.extractDocument(text);assert.equal(r.format,'EUROTAX');sane(r);assert.equal(total(r),723.2);assert.deepEqual(codes(r),[]);assert.ok(r.items.some(i=>i.name.startsWith('Wykładziny')&&i.qty===2&&i.unit_price===110));assert.equal(r.items.filter(i=>/Robocizna|Klient/.test(i.name)).length,0);assert.equal(r.reductions[0].percent,80)}})

const LIST=`Kosztorys Eurotax
Opis czynności  Miejsce  Rodzaj  Czas  Części
Okładzina zderzaka przedniego  WY  1,50/0,50  860,00
Maksymalna akceptowana kwota netto po udokumentowaniu naprawy  860,00/FORD
Reflektor kpl.  R  WY  0,50/0,00  459,00 M
Podłużnica  R  WY  6,20  1 627,00
Błotnik przedni  R  NA  1,00  0,00
Łącznie  7,70  2 946,00
Lakierowanie  Miejsce  Rodzaj  Stopień  Czas  Materiał
Zderzak przedni k  200  K1R  1,30  474,10
Przygotowanie blacha (Na pojeździe bez lak. wstępnego)  200  L  2,30  93,00
Łącznie  3,60  567,10
Podsumowanie  Rbg.  Stawka  Kwota
Części zamienne  2 946,00
Materiał lakierniczy [100,00 %]  567,10
Blacharz  7,70  70,00  539,00
Lakiernik  3,60  80,00  288,00
Koszt naprawy łącznie (netto)  4 340,10
VAT (Materiał) 23,0%  807,99
Koszt naprawy łącznie (brutto)  5 338,32`
test('Eurotax z cenami części: część i jej montaż osobno, liczy się czas po odjęciu prac powiązanych',()=>{
 const r=X.extractDocument(LIST);sane(r);assert.equal(total(r),4340.1);assert.deepEqual(codes(r),[]);assert.ok(r.items.every(i=>!i.check));assert.equal(r.fields.gross.value,5338.32)
 assert.deepEqual(r.items.filter(i=>i.category==='CZESC').map(i=>i.total),[860,459,1627]);assert.deepEqual(r.items.filter(i=>/MECHANIKA|BLACH/.test(i.category)).map(i=>i.qty),[.5,6.2,1])
})
test('Eurotax z obniżonym materiałem: jedna kwota z podsumowania do sprawdzenia, suma się zgadza',()=>{const r=X.extractDocument(LIST.replace('[100,00 %]  567,10','[50,00 %]  283,55').replace('4 340,10','4 056,55'));assert.equal(total(r),4056.55);assert.deepEqual(codes(r),[]);const m=r.items.filter(i=>i.category==='MATERIAL_LAKIER');assert.deepEqual([m.length,m[0].total,m[0].check],[1,283.55,true]);assert.equal(r.reductions[0].percent,50)})

test('euro nigdy nie zapisuje się jako złotówki, a DAT jest oznaczony jako niesprawdzony',()=>{
 const e=X.extractDocument('SilverDAT\nHECKBLECH 91106 448,91\nReparaturkosten netto 6.853,11 €');assert.deepEqual([e.items.length,codes(e),e.fields.net],[0,['CURRENCY'],undefined])
 const d=X.extractDocument('Kalkulacja SilverDAT\nZderzak tylny 85022600A 617,76 zł\nRazem netto 617,76 zł');assert.deepEqual([d.items.length,codes(d)],[1,['LAYOUT']])
 assert.deepEqual(X.extractDocument('Razem netto 100,00 zł').reductions,[])
})
test('odstęp między kolumnami PDF zostaje jako podwójna spacja',()=>{const t=(str,x,width)=>({str,width,transform:[1,0,0,1,x,700]});assert.equal(linesFromItems([t('953',60,18),t('701.81',200,36),t('AB0029',10,40)]),'AB0029  953  701.81');assert.equal(linesFromItems([t('KD   2',0,36),t('220,00',38,36)]),'KD  2 220,00')})
test('kwota na końcu wiersza ma wszystkie możliwe odczyty',()=>{assert.deepEqual(L.tails('A 953 701.81','.').map(x=>x.value),[701.81,953701.81]);assert.deepEqual(L.tails('A 70 490.00','.').map(x=>x.value),[490,70490]);assert.deepEqual(L.tails('Stawka 1/2 220,00',',').map(x=>x.value),[220])})
