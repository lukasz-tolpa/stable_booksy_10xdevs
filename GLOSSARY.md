# getona.horse

Rezerwacja jazd konnych: ośrodek układa grafik dnia i limity miejsc u instruktorów, jeździec zapisuje się na wolne miejsce, a konia przydziela mu ośrodek.

## Language

Słowa z _Avoid_ nie występują w interfejsie ani w dokumentach. Wyjątek: teksty dla wyszukiwarek (tytuł strony, opis, fraza pod hasłem) mogą użyć słów, które ludzie wpisują w wyszukiwarkę, np. „stajnia” czy „rezerwacja jazd”.

**getona.horse**:
Nazwa produktu, w tekście zawsze małymi literami i z kropką, taka sama jak adres. Czyta się ją jako zdanie „get on a horse”.
_Avoid_: Stable Booksy, Get On A Horse, GetOna, Getona

**Konto**:
Jedno konto jednej osoby w getona.horse, niezależnie od tego, kim jest w ośrodkach. To, czy osoba jest jeźdźcem, pensjonariuszem, instruktorem albo właścicielem, wynika z jej zapisów, koni i powiązań w danym ośrodku, nie z rodzaju konta.
_Avoid_: konto jeźdźca, konto instruktora (jako rodzaj konta), rola konta

**Ośrodek**:
Stadnina, w której pracują instruktorzy; jeden z nich jest jej właścicielem. Gdy mowa, że coś robi ośrodek (układa grafik, przydziela konia, odwołuje zapis), robi to właściciel — a grafik także instruktor z uprawnieniem do układania grafiku, konia zaś także instruktor przy zapisach na swoje sloty.
_Avoid_: stajnia, klub

**Jeździec**:
Osoba z kontem, która zapisuje się na jazdy w ośrodkach. Jeźdźcem może być każda osoba z kontem, także instruktor; nikt nie zapisuje się na slot instruktora, z którym powiązane jest jego konto.
_Avoid_: uczeń, kursant, klient

**Pensjonariusz**:
Jeździec, który ma w ośrodku co najmniej jednego konia pensjonatowego. O tym, kto jest pensjonariuszem, decyduje własność konia, nie dyscyplina — jeździec skaczący na koniu ośrodka jest jeźdźcem rekreacyjnym. Pensjonariusz nie jeździ rekreacyjnie: jeździ tylko na swoich koniach pensjonatowych, a zapis na slot rekreacyjny jest mu odmawiany. Jeździec jest pensjonariuszem w każdym miesiącu, w którym trwał pobyt choć jednego jego konia. Pensjonariusz widzi zajętość placów ośrodka.
_Avoid_: właściciel konia, prywaciarz

**Koń ośrodka**:
Koń należący do ośrodka, przydzielany jeźdźcom do jazd. Tylko konie ośrodka są końmi pracującymi, które ograniczają limity miejsc. Imię konia ośrodka w służbie jest w ośrodku niepowtarzalne, bez względu na wielkość liter; konie pensjonatowe i konie wycofane ze służby tej reguły nie dotyczą.
_Avoid_: koń stadninowy, koń szkółkowy

**Koń pensjonatowy**:
Prywatny koń pensjonariusza, który stoi w ośrodku. Chodzi tylko pod swoim właścicielem: ośrodek nie przydziela go innym jeźdźcom. Konia pensjonatowego dodaje właściciel ośrodka, wskazując pensjonariusza po adresie e-mail jego konta.
_Avoid_: koń prywatny

**Pobyt**:
Okres od dnia przyjazdu do dnia wyjazdu, w którym koń pensjonatowy stoi w ośrodku. Pobyt kończy każda ze stron: ośrodek albo pensjonariusz, wpisując dzień wyjazdu — nie późniejszy niż dziś i nie wcześniejszy niż ostatnia jazda konia; ośrodek może ten dzień poprawić, a pensjonariusz widzi każdą zmianę. Usunięcie konta pensjonariusza kończy pobyty jego koni we wszystkich ośrodkach.

**Opłata za pensjonat**:
Miesięczna kwota za jednego konia pensjonatowego, wchodząca do rozliczenia jego właściciela za każdy miesiąc, w którym trwa pobyt konia — w całości, także w miesiącu przyjazdu i wyjazdu. Obowiązuje od wskazanego miesiąca, jak stawka: zmiana nie przelicza minionych miesięcy, a — jak pierwsza stawka ośrodka — pierwsza opłata konia obowiązuje też we wszystkich wcześniejszych miesiącach jego pobytu. Koń bez opłaty nie ma kwoty, więc rozliczenie jego właściciela nie ma „Do zapłaty”.
_Avoid_: pensjonat (jako koszt dodatkowy), czynsz

**Instruktor**:
Osoba z kontem prowadząca jazdy w jednym ośrodku; ta sama osoba ucząca w innym ośrodku jest tam innym instruktorem. Instruktor powstaje z przyjęcia zaproszenia właściciela; widzi swoje sloty z zapisanymi jeźdźcami i przydziela im konie. Konto jest powiązane z najwyżej jednym instruktorem naraz, a osoba może je sama odłączyć — instruktor staje się wtedy nieaktywny; ponowne zaproszenie tej samej osoby przywraca tego samego instruktora. Nazwą instruktora jest imię i nazwisko z jego konta — zmienia się razem z nim, a dwóch instruktorów ośrodka może nazywać się tak samo. Instruktora się dezaktywuje, nie usuwa: nie można go dodać do nowego dnia, ale zostaje w dniach już ułożonych i przy dawnych zapisach. Dezaktywacja odbiera kontu to, co instruktorskie — sloty, uprawnienie do układania grafiku i powiadomienia ośrodka — ale nie samo konto; ponowna aktywacja nie przywraca uprawnienia. Gdy osoba usunie konto, instruktor zostaje nieaktywny, bez powiązania z kontem, i nikt go już nie aktywuje.
_Avoid_: trener, prowadzący

**Właściciel**:
Instruktor, który ma w ośrodku wszystkie uprawnienia. Każdy ośrodek ma dokładnie jednego właściciela; może on nie prowadzić żadnej jazdy i nie można go dezaktywować.
_Avoid_: admin, administrator, kierownik

**Zaproszenie**:
Propozycja uczenia w ośrodku, którą właściciel kieruje na adres e-mail osoby; osoba dostaje link e-mailem, a właściciel może go też przekazać sam. Brak e-maila nie unieważnia zaproszenia. Dopóki nikt go nie przyjmie, instruktora nie ma i nie da się mu ułożyć grafiku. Przyjąć je może tylko konto o tym adresie — istniejące albo zakładane z linku; przyjęcie przez konto, które uczy w innym ośrodku, odłącza je od tamtego instruktora.

**Uprawnienie do układania grafiku**:
Zgoda właściciela dla instruktora na układanie całego grafiku dnia ośrodka — koni pracujących i limitów miejsc wszystkich instruktorów — tak jak robi to właściciel. Właściciel może je w każdej chwili odebrać.
_Avoid_: rola, admin grafiku

**Dyscyplina**:
Rodzaj jazdy z ustalonego zbioru: skoki, ujeżdżenie, rekreacja. Instruktor ma dyscypliny, które może prowadzić; slot ma jedną dyscyplinę spośród dyscyplin swojego instruktora. Jeździec widzi dyscyplinę przy slocie.
_Avoid_: rodzaj treningu, specjalizacja

**Dyscyplina zamknięta**:
Dyscyplina, której sloty w danym ośrodku widzą i na które zapisują się tylko jeźdźcy z dopuszczeniem. Ośrodek sam decyduje, które dyscypliny zamyka; pozostałe są otwarte dla wszystkich jeźdźców. Jeździec bez dopuszczenia nie dowiaduje się o ukrytych slotach: dzień, w którym nie widzi żadnego slotu, w ogóle mu się nie pokazuje, a sam ośrodek widzi zawsze.

**Dopuszczenie**:
Zgoda właściciela, by jeździec zapisywał się w jego ośrodku na sloty danej dyscypliny zamkniętej. Właściciel wskazuje jeźdźca po adresie e-mail jego konta, także takiego, który nie ma jeszcze żadnego zapisu w ośrodku. Odebranie dopuszczenia nie odwołuje przyszłych zapisów jeźdźca — ośrodek może je odwołać sam.
_Avoid_: grupa, uprawnienie jeźdźca

**Slot**:
Jedna godzina jednego instruktora w danym dniu, na jednym placu, z własnym limitem miejsc. Slot jest rekreacyjny albo treningowy; rodzaj i plac ustawia ośrodek przy układaniu grafiku.
_Avoid_: termin, okienko

**Plac**:
Nazwane miejsce jazd w ośrodku, np. hala, duży plac, lonżownik. Ośrodek sam zakłada swoje place; nazwa placu jest unikalna w ośrodku.
_Avoid_: ujeżdżalnia, arena, maneż

**Zajętość placów**:
Liczba zajętych miejsc w slotach na każdym placu w każdej godzinie dnia, z instruktorem i rodzajem slotu, bez jeźdźców i koni. Widzą ją pensjonariusze — by nie wjeżdżać na plac pełen jazd — i ośrodek; jeździec rekreacyjny jej nie widzi.
_Avoid_: obłożenie placu

**Slot treningowy**:
Slot, na który zapisują się tylko pensjonariusze, jadąc na swoich koniach pensjonatowych. Widzi go każdy pensjonariusz ośrodka, bez dopuszczenia. Nie zużywa koni ośrodka.
_Avoid_: trening, slot prywatny

**Limit miejsc**:
Liczba jeźdźców, których instruktor przyjmie w jednym slocie; zero oznacza, że w tej godzinie nie prowadzi jazdy. Suma limitów slotów rekreacyjnych w jednej godzinie nie przekracza liczby koni ośrodka pracujących tego dnia.
_Avoid_: pojemność, liczba miejsc

**Szkic**:
Niezapisany grafik dnia, który formularz podpowiedział z ostatnio ułożonego dnia ośrodka. Jeźdźcy go nie widzą — dzień pojawia się u nich dopiero po zapisie.
_Avoid_: wersja robocza, projekt grafiku

**Zapis**:
Chęć jazdy jednego jeźdźca w jednym slocie. Zapis jest oczekujący, aktywny, odrzucony, odwołany albo wygasły; miejsce w slocie zajmuje tylko zapis aktywny. Jeździec ma w ośrodku najwyżej jeden oczekujący albo aktywny zapis na daną godzinę.
_Avoid_: rezerwacja, booking, prośba

**Zapis oczekujący**:
Zapis, o którym ośrodek jeszcze nie zdecydował. Nie zajmuje miejsca w slocie, więc na to samo wolne miejsce może czekać kilku jeźdźców. Kończy się przyjęciem, odrzuceniem, odwołaniem przez jeźdźca albo wygaśnięciem. Liczbę zapisów oczekujących na slot widzi ośrodek, a przy slotach treningowych także pensjonariusze; jeździec rekreacyjny widzi tylko wolne miejsca i swój własny zapis.
_Avoid_: zapis niepotwierdzony, prośba o zapis

**Przyjęcie zapisu**:
Decyzja ośrodka, która zmienia zapis oczekujący w aktywny i zajmuje miejsce w slocie. Przyjmuje właściciel albo instruktor, gdy zapis jest na jego slot. Przyjęcie ponad limit miejsc jest odmawiane.
_Avoid_: akceptacja, potwierdzenie

**Odrzucenie zapisu**:
Decyzja ośrodka, że zapisu oczekującego nie przyjmie, zawsze z powodem, który jeździec widzi. Gdy slot się zapełni, pozostałe zapisy oczekujące na ten slot są odrzucane same z powodem „Brak miejsc”, a gdy slot zniknie z grafiku albo dostanie limit zero — z powodem „Ośrodek zmienił grafik”. Jeździec może zapisać się na ten sam slot ponownie.
_Avoid_: odmowa, zapis nieprzyjęty

**Wygaśnięcie zapisu**:
Koniec zapisu oczekującego, o którym ośrodek nie zdecydował do terminu slotu. Wygasły zapis nie jest jazdą ani odwołaniem.

**Powiadomienie**:
Wiadomość w getona.horse o zdarzeniu przy zapisie albo o wpisaniu konia pensjonatowego, widoczna po zalogowaniu, przeczytana albo nieprzeczytana. Ośrodek dostaje powiadomienie o nowym zapisie oczekującym i o odwołaniu zapisu aktywnego przez jeźdźca, jeździec — o przyjęciu, odrzuceniu z powodem, wygaśnięciu i odwołaniu przez ośrodek swojego zapisu oraz o tym, że ośrodek wpisał jego konia pensjonatowego. Właściciel dostaje powiadomienia ośrodka o wszystkich slotach, instruktor — o swoich.
_Avoid_: alert, notyfikacja

**Przydział konia**:
Wskazanie konia do zapisu przez ośrodek albo przez instruktora, gdy zapis jest na jego slot — w dowolnym momencie, także po terminie. Koń pochodzi z koni pracujących tego dnia. Przy zapisie na slot treningowy koniem jest koń pensjonatowy zapisanego pensjonariusza: jedyny — przydzielony od razu, jeden z kilku — wybrany przez pensjonariusza przy zapisie. Koń ma najwyżej jednego jeźdźca w danej godzinie; zapis może pozostać bez konia. Jeździec widzi przydzielonego konia przy swoim zapisie.
_Avoid_: wybór konia

**Jazda**:
Aktywny zapis, którego termin już minął. Obecność jeźdźca nie jest potwierdzana — nieodwołany zapis liczy się jako jazda. W tekstach dla jeźdźca „jazda” oznacza także jazdę nadchodzącą; w statystykach, podsumowaniu miesiąca i rozliczeniach liczy się tylko jazda w tym wąskim znaczeniu.
_Avoid_: lekcja, zajęcia, trening

**Okres statystyk**:
Dowolny zakres dat wybrany przez ośrodek, dla którego liczone są statystyki.
_Avoid_: miesiąc rozliczeniowy

**Podsumowanie miesiąca**:
Jazdy każdego jeźdźca w ośrodku w jednym miesiącu kalendarzowym: ich liczba i daty, osobno dla jeźdźców rekreacyjnych i pensjonariuszy. Właściciel widzi wszystkich jeźdźców ośrodka, instruktor — jeźdźców ze swoich slotów, jeździec — tylko siebie. W bieżącym miesiącu liczą się jazdy do teraz; nadchodzące zapisy i odwołania nie wchodzą. Jeźdźcy zanonimizowani występują łącznie, z samą liczbą jazd, bez dat.
_Avoid_: raport miesięczny, zestawienie treningów

## Rozliczenia

**Rozliczenie**:
Kwota, którą jeździec jest winien ośrodkowi za jeden miesiąc kalendarzowy: jego jazdy w tym miesiącu razy stawka plus koszty dodatkowe, a u pensjonariusza także opłaty za pensjonat jego koni. Przygotowuje je właściciel. Jeźdźcy zanonimizowani nie mają rozliczenia. Opłacenie rozliczenia nie jest śledzone.
_Avoid_: faktura, rachunek, miesiąc rozliczeniowy

**Stawka**:
Cena jednej jazdy w ośrodku. Ośrodek ma dwie stawki ośrodka: rekreacyjną — za jazdę na koniu ośrodka — i treningową — za jazdę pensjonariusza na jego koniu pensjonatowym; jeździec może mieć stawkę indywidualną, która zastępuje stawkę ośrodka jego rodzaju jazd. Stawka obowiązuje od wskazanego miesiąca, więc jej zmiana nie przelicza minionych miesięcy; tylko pierwsza stawka ośrodka obowiązuje też we wszystkich wcześniejszych miesiącach, a jeździec bez stawki indywidualnej liczy się po stawce ośrodka. Wszystkie jazdy jeźdźca w jednym miesiącu liczą się po tej samej stawce.
_Avoid_: cena, cennik, taryfa

**Koszt dodatkowy**:
Pozycja rozliczenia poza jazdami i opłatą za pensjonat (np. wyjazd na zawody, kowal, praca konia pod instruktorem), z nazwą i kwotą, dopisana przez właściciela jednemu jeźdźcowi na jeden miesiąc — także gdy jeździec nie miał w nim żadnej jazdy.
_Avoid_: opłata, dopłata

## Statystyki

**Godziny jazd**:
Suma czasu trwania jazd w okresie statystyk — nie liczba jazd, choć przy slotach godzinowych obie liczby są równe.

**Obciążenie konia**:
Godziny jazd jednego konia w okresie statystyk, osobno dla koni ośrodka i koni pensjonatowych. Obejmuje także konie zdezaktywowane po tym okresie; jazdy bez przydziału konia nie wchodzą do żadnego obciążenia.

**Obłożenie grafiku**:
Udział miejsc wystawionych przez ośrodek w okresie statystyk (suma limitów miejsc), na których odbyła się jazda — osobno dla slotów rekreacyjnych i treningowych.
_Avoid_: frekwencja, wykorzystanie

**Odwołanie**:
Zapis odwołany przed terminem przez jeźdźca albo przez ośrodek; zwalnia miejsce w slocie i przydzielonego konia i nie jest jazdą. Jeździec może też odwołać swój zapis oczekujący, ale w statystykach liczą się tylko odwołania zapisów aktywnych. Odwołanie zostaje w statystykach także wtedy, gdy ośrodek później zmieni grafik i slot zniknie. Jeździec widzi, kto odwołał; w statystykach jeźdźca liczą się tylko odwołania jego własne.
_Avoid_: anulowanie, rezygnacja, wypisanie

**Jeździec zanonimizowany**:
Jeździec po usunięciu konta: jego jazdy zostają w statystykach ośrodka, ale bez powiązania z osobą. Usunięcia konta nigdy się nie odmawia — także pensjonariuszowi, którego koń stoi w ośrodku.
W statystykach wszyscy zanonimizowani jeźdźcy występują łącznie, jako „Usunięci jeźdźcy".

## Środowiska

**UAT**:
Jedyne wdrożone środowisko getona.horse: służy do testów akceptacyjnych i pokazów, a wszystkie jego dane są testowe. To nie jest produkcja.
_Avoid_: produkcja, prod, środowisko produkcyjne (o tym środowisku)

**Produkcja**:
Środowisko, w którym prawdziwe ośrodki pracują na prawdziwych danych. Projekt jeszcze go nie ma.
