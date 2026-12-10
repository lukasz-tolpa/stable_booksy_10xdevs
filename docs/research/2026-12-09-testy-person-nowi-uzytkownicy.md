# Testy person: flow nowego użytkownika w czterech rolach

Data badania: 2026-12-09. Dokument jest zapisem jednorazowego badania, a nie żywą specyfikacją — opisuje stan aplikacji z dnia testu.

## 1. Wynik w skrócie

Wszystkie cztery persony przeszły swój flow do końca. U Instruktora, Jeźdźca rekreacyjnego i Pensjonariusza aplikacja działa, a problemem jest zrozumiałość. U Właściciela są dwa poważne błędy działania: utrata danych grafiku po błędzie walidacji (B-01) i fałszywy błąd po rejestracji (B-03, niepotwierdzony).

| Persona              | Zrozumiałość | Działanie | Najważniejszy wniosek                                        |
| -------------------- | ------------ | --------- | ------------------------------------------------------------ |
| Właściciel           | 3,5/5        | 3/5       | odrzucony zapis grafiku kasuje cały formularz                |
| Instruktor           | 3/5          | 5/5       | przed przyjęciem zaproszenia nic nie mówi mu o jego roli     |
| Jeździec rekreacyjny | 3/5          | 4/5       | zapis trwa minutę, ale nie wiadomo, na jaką jazdę i co dalej |
| Pensjonariusz        | 3/5          | 5/5       | cisza przed wpisaniem konia i w chwili jego wpisania         |

Oceny wystawiły persony (agenci) w skali 1–5; to ocena jakościowa, nie pomiar.

## 2. Metoda

- **Wykonawcy:** czterech subagentów AI, każdy w roli jednej persony, każdy we własnej karcie Chrome (rozszerzenie Claude in Chrome). Agenci mieli zakaz czytania kodu i dokumentacji w roli persony oraz zakaz zgadywania adresów URL — klikali to, co widać na ekranie.
- **Środowisko:** lokalny serwer `astro dev` na `:4321`, lokalny Supabase, potwierdzanie e-maila wyłączone.
- **Testowany kod:** worktree `.claude/worktrees/fix-landing`, gałąź `fix/strona-glowna-zalogowany`, commit `0f6be43`. Od `feat/grafik-kalendarz` (`2183085`) różni się 11 plikami strony głównej (wejścia dla zalogowanego, „Mój panel”). Uwagi o stronie głównej i `/dla-jezdzcow` dotyczą wersji z tą poprawką.
- **Izolacja sesji:** każda persona pracowała na własnym hoście `*.localhost:4321`, bo ciasteczka sesji są per host.
- **Dzień testu w aplikacji:** „dziś” = środa 9 grudnia 2026, „jutro” = czwartek 10 grudnia 2026.
- **Budżet:** 54–130 akcji w przeglądarce na personę, 4–10 minut.

### Ograniczenia badania

- Persony to agenci AI, nie ludzie: dobrze wyłapują brakujące komunikaty i niespójności, słabiej oddają prawdziwą frustrację i nawyki.
- Testy szły równolegle na jednej bazie i w jednym Chrome. Co najmniej jedno zgłoszenie (B-03) mogło być skutkiem tej równoległości.
- Tylko widok desktopowy (szerokość ok. 1040 px). Widoku mobilnego nie sprawdzała żadna persona.
- Każdy flow przeszedł raz; żaden błąd nie był powtarzany dla potwierdzenia.
- Katalog ośrodków zawierał dane testowe e2e („Ośrodek E2E …”), co zaburzało odbiór listy.

## 3. Persony

| Rola                 | Persona                | Opis                                                                                           | Host persony                   | Konto testowe                         |
| -------------------- | ---------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------- |
| Właściciel           | Grażyna Malinowska, 52 | mała stajnia, 6 koni szkółkowych, dotąd zeszyt i telefon; przeciętnie obyta z komputerem       | `wlasciciel.localhost:4321`    | `grazyna.malinowska.test@example.com` |
| Instruktor           | Tomasz Kruk, 29        | nowy instruktor w Stadninie Pod Dębem; właściciel powiedział „dodam cię, załóż konto”          | `instruktor.localhost:4321`    | `tomasz.kruk.test@example.com`        |
| Jeździec rekreacyjny | Ola Wiśniewska, 34     | jeździ raz w tygodniu na koniach ośrodka, dotąd umawiała się SMS-em; zna Booksy                | `jezdziec.localhost:4321`      | `ola.wisniewska.test@example.com`     |
| Pensjonariusz        | Michał Sowa, 41        | własny koń Bursztyn w Stajni Nad Rzeką, trenuje skoki; właścicielka powiedziała „wpiszę konia” | `pensjonariusz.localhost:4321` | `michal.sowa.test@example.com`        |

Konta pomocnicze z seeda (hasło `sekret123`), użyte tam, gdzie flow wymaga ruchu po stronie ośrodka:

- `osrodek.debem@example.com` — dodanie i zaproszenie Tomasza, slot dla niego; przyjęcie zapisu Oli.
- `osrodek.rzeka@example.com` — wpisanie konia Bursztyn, slot treningowy, przyjęcie zapisu Michała.
- `piotr.nowak@example.com` — zapis na slot Tomasza, żeby instruktor miał co przyjmować.

Czwartą personę (Pensjonariusz) dobrał wykonawca badania; w zleceniu wymieniono trzy role.

## 4. Przebyte ścieżki

### 4.1 Właściciel

1. Strona główna → „Załóż ośrodek”.
2. Rejestracja `/auth/signup?wejscie=osrodek` — konto powstało, ale z błędem (B-03).
3. Ręczne logowanie → „Załóż stadninę” („Stajnia Malinowy Gaj”, Wieliczka) → Panel ośrodka.
4. Konie: Baron, Iskra (z notatką), celowo druga „Iskra”.
5. Place: domyślny „Plac” + dodana „Kryta ujeżdżalnia”.
6. Instruktorzy: dodana Kasia Lis, utworzony link zaproszenia.
7. Grafik na 10.12: 10:00–14:00, 3 konie, 2 instruktorki. Zapisany za drugim podejściem (B-01); panel pokazuje „Jutro · ułożony · 0/9”.
8. Obejrzane: Zapisy do przyjęcia, Zapisy dnia, Pensjonariusze, Rozliczenia (ustawiona stawka 80 zł), Statystyki, Podsumowanie miesiąca, Zajętość placów.

### 4.2 Instruktor

1. Strona główna: widoczne tylko „Załóż ośrodek” i „Jeździsz konno? Załóż konto”; „Zaloguj się” i „Załóż konto” pod „Menu”.
2. Rejestracja przez Menu → „Załóż konto” — od razu zalogowany.
3. Przed dodaniem przez ośrodek: `/jezdziec`, zwykły panel jeźdźca.
4. Pomocnik-właściciel: „Instruktorzy” → dodanie „Tomasz Kruk” → „Zaproś” → e-mail → „Utwórz link zaproszenia”. Aplikacja nie wysyła e-maila i mówi to wprost.
5. Link otwarty na zalogowanym koncie → „Dołącz do ośrodka — Stadnina Pod Dębem” → „Przyjmij zaproszenie” → `/instruktor` „Moje sloty”, w pasku przełącznik „Jeżdżę / Uczę”.
6. Pomocnik: slot 10:00, limit 2, Padok treningowy; Piotr Nowak zapisuje się na ten slot.
7. Powiadomienie „Nowy zapis czeka na przyjęcie” → „Zapisy do przyjęcia” → „Przyjmij” → „Zapis przyjęty. Jeździec ma miejsce w slocie.”
8. Przydział konia Kasztan → „Przydział konia zapisany.”
9. „Podsumowanie miesiąca” — puste (jazda dopiero jutro).

### 4.3 Jeździec rekreacyjny

1. Strona główna → „Dla jeźdźców” → „Załóż konto”.
2. Rejestracja → od razu „Start i ośrodki” („Cześć, Ola.”).
3. Wyszukiwarka: „pod debem” — nic; „dębem” — znajduje (B-05).
4. Strona ośrodka otwiera się na jutrze, „25 wolnych slotów”.
5. „Zapisz się” przy 9:00, Joanna Wrona, Hala → zielony baner, przycisk „Czekasz na przyjęcie”.
6. „Moje zapisy” → „Czeka na przyjęcie” → „Odwołaj” → Historia „odwołany przez Ciebie”.
7. Ponowny zapis na ten sam termin — działa.
8. Pomocnik-właściciel przyjmuje zapis → u Oli licznik 1 na dzwonku, powiadomienie „Ośrodek przyjął Twój zapis”, w „Moich zapisach” tekst „Koń zostanie przydzielony”.

Od rejestracji do wysłanego zapisu: 2 kliknięcia i 2 ekrany (karta ośrodka → „Zapisz się”); z wyszukiwarką 3–4 akcje.

### 4.4 Pensjonariusz

1. Strona główna → „Jeździsz konno? Załóż konto” → rejestracja → „Start i ośrodki”.
2. Przed wpisaniem konia: zakładki „Start i ośrodki”, „Moje zapisy”, „Podsumowanie miesiąca”; wszystkie sloty mają „Zapisz się”, bez rodzaju slotu.
3. Pomocnik-właścicielka: „Pensjonariusze” → „Dodaj konia pensjonatowego” (imię konia, e-mail pensjonariusza, dzień przyjazdu) → „Dodano konia pensjonatowego.”
4. Po wpisaniu: nowe zakładki „Moje konie” i „Zajętość placów”. „Moje konie”: Bursztyn, „od 9 grudnia 2026 — trwa”.
5. „Zajętość placów”: dziś „Ośrodek nie ułożył grafiku na ten dzień.”, jutro lista godzin z rodzajem slotu i liczbą zajętych miejsc.
6. Pomocnik dodaje slot treningowy 14:00 (limit 1, Tomasz Lis), wydłużając godziny pracy z 14:00 do 15:00.
7. Zapis „na koniu Bursztyn” → „Zapisano na jazdę. Zapis czeka na przyjęcie przez ośrodek…” → po przyjęciu karta „Najbliższa jazda 14:00 · Tomasz Lis · Bursztyn” i powiadomienie.
8. Sloty rekreacyjne w swojej stajni: szara etykieta „Slot rekreacyjny — nie dla pensjonariuszy” zamiast przycisku.
9. „Podsumowanie miesiąca”: „W grudniu 2026 nie jeździłeś.”

## 5. Błędy działania

Status: **zaobserwowany** = widziany raz w teście; **niepotwierdzony** = możliwy artefakt badania; żaden nie był odtwarzany ponownie.

| ID   | Waga    | Persona                               | Miejsce                                     | Opis                                                                                                                                                                                                                                                                                                                                            | Status          |
| ---- | ------- | ------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| B-01 | wysoka  | Właściciel                            | `/osrodek/grafik?dzien=2026-12-10`          | Przy 3 miejscach na 2 konie strona ostrzega („za mało koni 3 / 2”, „Za mało koni: 10:00”), ale „Zapisz grafik” jest aktywny. Po kliknięciu: „O 10:00 suma limitów miejsc (3) przekracza liczbę koni pracujących tego dnia (2). Obniż limity w tej godzinie albo dodaj konia.”, a godziny, konie, instruktorzy i sloty wracają do pustego stanu. | zaobserwowany   |
| B-02 | średnia | Właściciel                            | `/osrodek/pensjonariusze`                   | Po błędzie „Pod tym adresem e-mail nie ma konta. Pensjonariusz musi najpierw założyć konto w getona.horse.” pola imienia konia i e-maila są puste.                                                                                                                                                                                              | zaobserwowany   |
| B-03 | wysoka  | Właściciel                            | `/auth/signup?wejscie=osrodek`              | Po „Załóż konto” przekierowanie na `/auth/signin` z komunikatem „Chwilowy problem z połączeniem. Spróbuj ponownie za chwilę.” Konto powstało, ręczne logowanie zadziałało. Wystąpiło raz, przy czterech równoległych testach; trzy rejestracje innych person (bez `wejscie=osrodek`) przeszły.                                                  | niepotwierdzony |
| B-04 | średnia | Właściciel, Instruktor, Pensjonariusz | `/osrodek/grafik`                           | Po udanym „Zapisz grafik” strona przeładowuje się na górę bez komunikatu. Po „Dodaj instruktora” też brak komunikatu, a nowa karta ląduje poza ekranem.                                                                                                                                                                                         | zaobserwowany   |
| B-05 | średnia | Jeździec                              | `/jezdziec?q=pod+debem`                     | „pod debem” → „Żaden ośrodek nie pasuje do wpisanej frazy.”; „dębem” znajduje Stadninę Pod Dębem. Wyszukiwarka nie ignoruje polskich znaków.                                                                                                                                                                                                    | zaobserwowany   |
| B-06 | średnia | Jeździec                              | `/dla-jezdzcow`, „Ile to kosztuje jeźdźca?” | Widoczny placeholder: „Konta pensjonariuszy: [DO POTWIERDZENIA: czy są bezpłatne]”.                                                                                                                                                                                                                                                             | zaobserwowany   |
| B-07 | średnia | Instruktor                            | `/instruktor` „Moje sloty”                  | Przy oczekującym zapisie slot pokazuje „zajęte 0 z 2” i „Nikt jeszcze się nie zapisał.”, a zakładka „Zapisy do przyjęcia” ma znaczek „1”.                                                                                                                                                                                                       | zaobserwowany   |
| B-08 | niska   | Pensjonariusz                         | `/jezdziec/osrodki/2?dzien=2026-12-10`      | Po zapisie nagłówek mówi „0 wolnych slotów”, a slot 14:00 „1 z 1 wolne” i „1 czeka na przyjęcie”.                                                                                                                                                                                                                                               | zaobserwowany   |
| B-09 | niska   | Właściciel                            | `/osrodek/grafik`                           | Po poprawieniu grafiku (3/3 „komplet”) czerwony baner o przekroczeniu limitu wisi do następnego zapisu.                                                                                                                                                                                                                                         | zaobserwowany   |
| B-10 | niska   | Jeździec                              | `/jezdziec/osrodki/1`                       | Pasek dni („dziś 9”, „jutro 10”, „pt 11”…) nie wyróżnia wybranego dnia, także po kliknięciu.                                                                                                                                                                                                                                                    | zaobserwowany   |
| B-11 | niska   | Jeździec                              | strona ośrodka po zapisie (`…&sukces=1`)    | Strona wraca na górę, a baner mówi „Twój slot jest oznaczony poniżej”. Sprawdzone tylko dla 9:00.                                                                                                                                                                                                                                               | zaobserwowany   |
| B-12 | niska   | Jeździec, Pensjonariusz               | `/jezdziec/podsumowanie`                    | „W grudniu 2026 nie jeździłeś.” — rodzaj męski niezależnie od osoby.                                                                                                                                                                                                                                                                            | zaobserwowany   |
| B-13 | niska   | Jeździec                              | „Moje zapisy”                               | „Odwołaj” działa jednym kliknięciem, bez potwierdzenia i bez „cofnij”; przez ok. 2 s ekran się nie zmienia. Może być zamierzone.                                                                                                                                                                                                                | zaobserwowany   |
| B-14 | niska   | Właściciel                            | `/osrodek/konie`                            | Dwa konie o tym samym imieniu („Iskra”) przechodzą bez ostrzeżenia i są nie do odróżnienia w grafiku. Brak edycji i usuwania konia — tylko „Wycofaj ze służby”.                                                                                                                                                                                 | zaobserwowany   |
| B-15 | niska   | Właściciel                            | `/osrodek/grafik`                           | Przy otwartym oknie slotu strona pod spodem się przewija.                                                                                                                                                                                                                                                                                       | zaobserwowany   |
| B-16 | niska   | Właściciel                            | `/osrodek/zajetosc-placow`                  | Właściciel czyta „Ośrodek nie ułożył grafiku na ten dzień.” — tekst pisany jak dla jeźdźca.                                                                                                                                                                                                                                                     | zaobserwowany   |

Nie zaobserwowano: błędów 500, błędnych przekierowań, przeskoku na inny host, błędów w konsoli (konsola sprawdzana wyrywkowo).

## 6. Problemy ze zrozumiałością

### 6.1 Wspólne dla kilku ról

| ID   | Persony                               | Problem                                                                                                                                                                                                                                                                    |
| ---- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-01 | Właściciel, Instruktor, Pensjonariusz | Brak „co dalej” po rejestracji. Właściciel dostaje 7 dni „brak grafiku” i 11 pozycji menu bez kolejności kroków. Instruktor i Pensjonariusz lądują w zwykłym panelu jeźdźca („Nie masz zaplanowanych jazd — Wybierz ośrodek”), bez informacji, że czekają na ruch ośrodka. |
| U-02 | Instruktor, Pensjonariusz             | Zdarzenia po stronie ośrodka są ciche. Oczekujące zaproszenie nie pokazuje się w panelu — zgubiony link blokuje dołączenie. Wpisanie konia pensjonatowego nie daje powiadomienia ani banera; po cichu dochodzą dwie zakładki.                                              |
| U-03 | Właściciel, Jeździec                  | Słowo „slot” („Wolne sloty”, „Dodaj slot”, „Rodzaj slotu”, „Slot wrócił do puli wolnych”) jest obce. Strona „Dla jeźdźców” mówi „wolne miejsca”, panel „sloty”.                                                                                                            |
| U-04 | Jeździec, Instruktor                  | Strona główna mówi do właściciela („Aplikacja dla stajni”, „100 zł brutto miesięcznie”). Jeździec myśli, że płaci; instruktor nie ma wejścia dla siebie. Logowanie schowane pod „Menu” przy ok. 1040 px.                                                                   |
| U-05 | Instruktor, Pensjonariusz             | W stanie „przed ruchem ośrodka” oba konta mogą zapisać się na slot rekreacyjny (przyciski aktywne; skutek niesprawdzony).                                                                                                                                                  |
| U-06 | Jeździec, Pensjonariusz               | Licznik wolnych slotów zachowuje się nieintuicyjnie: po jednym zapisie spada z 25 do 22 (domysł: blokada „Masz już zapis o tej godzinie”); „1 z 1 wolne” obok „Czekasz na przyjęcie” nie mówi, czy miejsce jest zajęte.                                                    |

### 6.2 Właściciel

- **Skąd jeźdźcy wezmą mój ośrodek?** Po ułożeniu grafiku nie ma linku do udostępnienia ani podpowiedzi. „Zapisy do przyjęcia” mówi tylko „Gdy jeździec zapisze się na jazdę, jego zapis pojawi się tutaj.”
- **Pensjonariusz musi najpierw sam założyć konto** — ślepa uliczka pierwszego dnia; brak zaproszenia linkiem, jak u instruktora.
- **Trzy podobne strony:** „Zapisy” vs „Zapisy do przyjęcia”; „Podsumowanie miesiąca” vs „Rozliczenia” vs „Statystyki” — różnicę widać dopiero po wejściu.
- **„Stadnina” czy „ośrodek”:** „Załóż ośrodek” prowadzi do „Załóż stadninę”, dalej jest „Panel ośrodka”.
- **„Zakres 10–16 oznacza jazdy od 10:00 do 15:00.”** — wymaga namysłu; podpowiedź „ostatnia jazda o 13:00” przy polach jest lepsza.
- **„komplet”** przy „Koni zajętych” brzmi jak „wszystko zajęte przez jeźdźców”, a znaczy „tyle miejsc, ile koni”.
- **„Twoja nazwa instruktora … Tej nazwy nie zmienisz później.”** — niepokojące, bez wyjaśnienia.
- **Nawigacja:** z podstron wraca się tylko przez „Mój panel”; brak stałego menu sekcji.
- **Zapraszanie instruktora w dwóch krokach** (najpierw nazwa, potem „Zaproś” na karcie); pole linku jest wąskie i ucina adres; „Dezaktywuj” stoi tuż obok „Zaproś”.
- **„Gotowe” w oknie slotu nie zapisuje** — zapis dopiero przez „Zapisz grafik” na dole strony; łatwo wyjść bez zapisu.
- **Rozliczenia:** „Pierwsza stawka obowiązuje też we wszystkich wcześniejszych miesiącach” — zrozumiałe przy drugim czytaniu.
- **Rodzaj slotu w grafiku** widać tylko dla treningowego; karta w „Zapisy do przyjęcia” nie pokazuje konia pensjonariusza.

### 6.3 Instruktor

- **Jedyna wskazówka dla instruktora** to drobny tekst na dole rejestracji: „Uczysz jazdy? Zakładasz zwykłe konto. Sloty pojawią się po zaproszeniu od właściciela ośrodka, wystawionym na adres tego konta.” Ekran logowania ma czytelną sekcję „Kim jesteś w ośrodku? … Uczę jazdy”, ale nowy użytkownik tam nie trafia.
- **Link zaproszenia nazywa się `/auth/signup`** — osoba z kontem może się zawahać, czy ma zakładać drugie.
- **Po „Przyjmij zaproszenie” brak potwierdzenia** — od razu pusty stan „Nie prowadzisz żadnej jazdy od dziś.”
- **„Odśwież stronę, żeby zobaczyć najnowsze zapisy i odwołania.”** — ręczne odświeżanie jako instrukcja.
- **Podsumowanie miesiąca** nie wyjaśnia, że liczą się tylko odbyte jazdy.
- **Co mogę, a co tylko właściciel?** Jedyna wskazówka: „Godziny i limity miejsc ustala właściciel ośrodka w grafiku dnia.” Brak podglądu grafiku całego ośrodka.
- **Ekran przyjmowania zapisu:** „2 z 2 wolne”, bez poziomu jeźdźca i konia.

### 6.4 Jeździec rekreacyjny

- **Nie wiadomo, na co się zapisuje:** przy terminie tylko godzina, instruktor, miejsce i „1 z 1 wolne”. Brak rodzaju jazdy, czasu trwania, ceny, poziomu. „Lonżownik” i „Padok treningowy” nic nie mówią.
- **„Czeka na przyjęcie” bez „co dalej”:** kto decyduje, kiedy, jak się dowiem.
- **Po przyjęciu nie pada „Przyjęty”:** etykieta znika, pojawia się „Koń zostanie przydzielony”. W „Moich zapisach” nie ma miejsca jazdy.
- **Konto:** tylko „Sesja → Wyloguj się”; nie da się zmienić hasła, imienia ani dodać telefonu.
- **Podsumowanie miesiąca:** „Wybierz inny miesiąc strzałkami.” nie mówi, co tu będzie.

### 6.5 Pensjonariusz

- **„Co będzie dalej” przy rejestracji** opisuje wyłącznie jazdy rekreacyjne; brak wskazówki, że ośrodkowi trzeba podać dokładnie ten e-mail.
- **Własna stajnia nie jest wyróżniona** — była ostatnia na liście pięciu ośrodków.
- **„Slot rekreacyjny — nie dla pensjonariuszy”** nie mówi, dlaczego ani co zamiast; jedyny slot treningowy był na samym dole dnia.
- **„Zajętość placów”:** „1 zajęte miejsce” bez pojemności; brak przejścia do zapisu; godziny poza grafikiem niepokazane, więc nie wiadomo, czy plac jest wtedy wolny.
- **„Moje konie”:** „Zakończ pobyt” z datą domyślnie dziś, bez wyjaśnienia skutków. „Opłata nie jest ustawiona.” — bez „co dalej”.
- **„Podsumowanie miesiąca” nie wspomina o pensjonacie** mimo trwającego pobytu; słowo „rozliczenie” nie pada w widoku jeźdźca (domysł: sekcja pojawia się po ustawieniu opłaty).
- **Licznik „1” przy „Moje zapisy”** wygląda jak licznik nowości, a oznacza liczbę nadchodzących zapisów.
- **W obcej stajni rodzaj slotu nie jest widoczny.**

## 7. Co działa dobrze

- Rejestracja: jeden krótki formularz z panelem „Co będzie dalej”, bez potwierdzania e-maila; u trzech person logowała od razu.
- Strona główna od razu mówi właścicielowi, co to jest: „Bez telefonów, bez zeszytu, bez dubli.”
- Strona „Dla jeźdźców” dobrze tłumaczy cykl zapis → przyjęcie → koń → jazda.
- Zapis na jazdę jednym kliknięciem, grafik domyślnie na jutro, natychmiastowy baner; „Masz już zapis o tej godzinie” blokuje podwójny zapis.
- Pełna pętla zapis → przyjęcie → powiadomienie działa w obu ośrodkach.
- Ekran przyjęcia zaproszenia: „Zaproszenie przyjmujesz na konto … — Twoje zapisy, konie i podsumowania zostają, a obok nich zobaczysz swoje sloty.”
- Przełącznik „Jeżdżę / Uczę” zrozumiały od razu.
- Zaproszenie instruktora po stronie właściciela: „Przekaż go instruktorowi SMS-em, komunikatorem albo e-mailem — aplikacja niczego nie wysyła.”
- „Przyjmij” / „Odrzuć” z polem powodu („Jeździec zobaczy ten powód w swoich zapisach.”); lista koni oznacza zajęte.
- Puste stany prawie wszędzie mają wyjaśnienie („Dodaj pierwszego konia — bez tego nie da się ułożyć grafiku dnia”).
- Ostrzeżenie „za mało koni” pojawia się na żywo.
- Okno slotu: limit +/−, plac, rodzaj z opisem („Jeźdźcy na koniach ośrodka” / „Pensjonariusze na swoich koniach”), „Ustaw cały dzień”.
- Przy slocie treningowym „na koniu Bursztyn” obok „Zapisz się”.
- Formularz „Dodaj konia pensjonatowego”: trzy pola, data domyślnie dziś.

## 8. Czego nie sprawdzono

- Widok mobilny (żadna persona).
- Odrzucenie zapisu z powodem i widok tego powodu u jeźdźca.
- „Dezaktywuj”, „Wycofaj ze służby”, „Zakończ pobyt”, „Zmień nazwę” placu.
- Rozliczenie z kwotą, opłata za pensjonat, PDF rozliczenia.
- Wejście Kasi Lis z linku zaproszenia; wygasły lub błędny link; link otwarty na koncie z innym e-mailem.
- Przycisk „Kopiuj link”, skrzynka pocztowa `localhost:54324`.
- Rejestracja na zajęty e-mail i błędy walidacji formularzy.
- Zapis konta „przed ruchem ośrodka” na slot rekreacyjny (U-05).
- Uprawnienie „Układa grafik”, strony Konto i Powiadomienia właściciela.
- Sekcje strony głównej poniżej pierwszego ekranu (znane tylko z tekstu).
- Równoległa edycja tego samego dnia grafiku („Zapisz grafik” wysyła cały dzień naraz).

## 9. Rekomendacje

Kolejność według wpływu na porzucenie aplikacji:

1. **Grafik nie może tracić danych** (B-01, B-04, B-09): zachować formularz po odrzuceniu albo blokować „Zapisz grafik”, dopóki widnieje „za mało koni”; po zapisie pokazać potwierdzenie. To samo dla formularza pensjonariusza (B-02).
2. **Odtworzyć B-03 w pojedynkę** i, jeśli się potwierdzi, naprawić zakończenie rejestracji właściciela.
3. **Stan „czekam na ośrodek”** (U-01, U-02): wejście „Uczę jazdy” i „Mam konia w pensjonacie” na stronie głównej i w rejestracji; oczekujące zaproszenie jako baner lub powiadomienie z „Przyjmij”; powiadomienie i baner po wpisaniu konia.
4. **Prowadzenie pierwszego dnia właściciela** (U-01): lista kroków konie → instruktorzy → grafik → link dla jeźdźców.
5. **Język jeźdźca** (U-03): rodzaj jazdy, czas i ewentualnie cena przy terminie; etykieta „Przyjęty — masz miejsce”; „miejsca/terminy” zamiast „sloty”; informacja, kto i kiedy decyduje.
6. **Szybkie poprawki:** B-05 (polskie znaki w wyszukiwarce), B-06 (placeholder), B-07 i B-08 (liczniki przy oczekującym zapisie), B-10 (wybrany dzień), B-12 (rodzaj gramatyczny).
7. **Pensjonariusz:** pojemność i akcja w „Zajętości placów”, sloty treningowe na górze, pensjonat w podsumowaniu miesiąca.

## 10. Dane pozostawione w lokalnej bazie

- Konta: `grazyna.malinowska.test@example.com`, `tomasz.kruk.test@example.com`, `ola.wisniewska.test@example.com`, `michal.sowa.test@example.com` (hasło `sekret123`).
- Ośrodek „Stajnia Malinowy Gaj” (Wieliczka): konie Baron, Iskra, Iskra; plac „Kryta ujeżdżalnia”; instruktorka Kasia Lis z nieprzyjętym zaproszeniem; grafik na 10.12; stawka 80 zł.
- Stadnina Pod Dębem: instruktor Tomasz Kruk z kontem; slot 10.12 10:00 (Padok treningowy, limit 2) z przyjętym zapisem Piotra Nowaka na koniu Kasztan; przyjęty zapis Oli 10.12 9:00 (Joanna Wrona, Hala) i jeden odwołany w historii.
- Stajnia Nad Rzeką: koń pensjonatowy Bursztyn (pobyt od 9.12.2026); grafik 10.12 wydłużony do 15:00, slot treningowy 14:00 (Tomasz Lis) z przyjętym zapisem Michała.

Przed `npm run test:db` lub e2e potrzebny jest `npx supabase db reset`.

## 11. Jak powtórzyć badanie

1. Uruchomić lokalny stack i serwer deweloperski na `:4321`; załadować seed.
2. Każdej personie dać własny host `<rola>.localhost:4321` i osobny host dla konta pomocniczego.
3. Zadać personie cele z rozdziału 3 i 4, zakazać czytania kodu i zgadywania adresów.
4. Wymagać raportu w układzie: przebyta ścieżka, błędy działania, niezrozumiałe miejsca, co było dobre, werdykt z ocenami 1–5, top 3 poprawki.
5. Dla porównywalności wyników używać tych samych person i identyfikatorów B-xx / U-xx; nowe zgłoszenia numerować dalej.

## 12. Weryfikacja błędów (2026-12-10)

Sprawdzone pętlą odtwarzającą na gałęzi `fix/strona-glowna-zalogowany` (`0f6be43`), serwer `astro dev`.

### B-01 — potwierdzony, deterministyczny

- **Odtworzenie:** test Playwright (świeży właściciel, jeden koń, slot z limitem 2, „Zapisz grafik”) — czerwony w 14 s: po odmowie pole „Od” ma wartość pustą zamiast „10”.
- **Mechanizm:** `src/pages/api/schedule/save.ts` po odmowie przekierowuje na stronę grafiku tylko z `dzien` i `error`; `src/pages/osrodek/grafik.astro` czyta z adresu wyłącznie `error`. Ułożony dzień nie jest nigdzie przenoszony, więc formularz renderuje się ze stanu bazy, czyli pusty.
- **Zasięg:** każda odmowa zapisu grafiku, nie tylko „za mało koni”.
- **Naprawa:** nie wykonana — wymaga decyzji, jak zachować szkic.

### B-03 — odtworzony 3 razy, przyczyna nieustalona

- **Odtworzenie:** rejestracja przez „Załóż ośrodek” na serwerze deweloperskim działającym od 23 godzin skończyła się na `/auth/signin` z „Chwilowy problem z połączeniem” 3 razy na ok. 50 prób; za każdym razem była to pierwsza próba po przerwie (ok. 70 s, 2 min, 4 min). Po przeładowaniu programu serwera błąd nie wrócił w 9 kolejnych próbach, także po przerwach 75–150 s. Na świeżo uruchomionym serwerze: 0 na 5.
- **Skąd komunikat:** `src/middleware.ts` — odczyt użytkownika albo profilu na `/osrodek` kończy się błędem, który strażnik sesji traktuje jak awarię.
- **Ślad z 2026-12-09:** log serwera ma dwa wpisy `[auth:session] PGRST303 "JWT issued at future"` (17:52:11 i 18:59:02; drugi ok. 20 s po starcie agenta Właściciela).
- **Wykluczone 2026-12-10:** rozjazd zegarów ponad próg. PostgREST odrzuca token dopiero przy `iat` o ponad 30 s w przyszłości, a zegar bazy zgadzał się z zegarem hosta co do sekundy w minutach, w których błąd wystąpił. Sam GoTrue i PostgREST, bez aplikacji: 0 na 71 prób, także po 100 s przerwy.
- **Nieustalone:** treść błędu z dzisiejszych wystąpień — log tego serwera nie był dostępny, a po przeładowaniu błąd przestał występować.
- **Wniosek roboczy:** błąd dotyczy długo działającego serwera deweloperskiego, a nie wejścia „Załóż ośrodek” ani równoległości testów. Czy występuje na produkcji (Workers), nie sprawdzono.

## 13. Naprawy (2026-12-10)

Gałąź `fix/grafik-szkic-po-odmowie` (od `feat/grafik-kalendarz`), worktree `.claude/worktrees/fix-grafik-szkic`. Każda poprawka powstała od czerwonego testu.

| Błąd | Commit    | Co się zmieniło                                                                                                                     | Test                                                                  |
| ---- | --------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| B-01 | `fd67247` | Formularz grafiku zapamiętuje wysłany dzień w `sessionStorage` i po odmowie zapisu startuje z niego; wejście bez odmowy usuwa wpis. | `e2e/schedule-refusal-keeps-draft.spec.ts`, `refused-draft.test.ts`   |
| B-03 | `0598fbb` | Strażnik sesji ponawia raz (po 300 ms) odczyt profilu i powiązania z instruktorem, gdy baza odrzuci token kodem PGRST303.           | `src/lib/auth/session.test.ts` (`retryOnFutureToken`)                 |
| B-04 | `4f3b754` | Przyjęty zapis grafiku wraca z `zapisano=1`, a strona pokazuje „Grafik dnia zapisany.”.                                             | `e2e/schedule-refusal-keeps-draft.spec.ts` (drugi scenariusz)         |
| B-12 | `741965d` | „nie jeździłeś.” → „nie było Twoich jazd.”                                                                                          | `rider.test.ts`, `summary.test.ts`, `e2e/month-summary-rider.spec.ts` |

### B-03 — przyczyna ustalona

- Log świeżo uruchomionego serwera pokazał `PGRST303 "JWT issued at future"` przy rejestracji 2026-12-10 13:22:36, przy zegarach hosta, GoTrue i bramki zgodnych co do sekundy.
- Baza wiedzy Supabase opisuje to jako znany błąd sprawdzania zegara w PostgREST sprzed 14.18 przy świeżo wydanych tokenach: <https://supabase.com/kb/troubleshooting/postgrest-error-pgrst303-jwt-issued-at-future-dc3630>.
- Lokalny stack ma PostgREST 14.10; plik `supabase/.temp/rest-version` zapisany przy ostatnim `supabase link` mówi 14.5 dla projektu zdalnego. Bieżącej wersji produkcyjnej nie sprawdzono.
- Ponowienie odczytu to osłona po stronie aplikacji. Po poprawce: 0 na 6 rejestracji po przerwach 70 s — przy częstości ok. 4 na 60 to nie jest dowód. Właściwa naprawa to aktualizacja PostgREST (lokalnie nowsze CLI, zdalnie „Project upgrades” w panelu Supabase).

### Nie zrobione

- **B-05** (wyszukiwarka bez polskich znaków): wyszukiwanie to `ilike` w bazie, więc poprawka wymaga migracji i testów bazy.
- **B-02, B-07–B-11, B-13–B-16**: nieodtworzone testem.
- **B-06**: znacznik `[DO POTWIERDZENIA]` jest celowy i czeka na decyzję o treści.
- **U-01–U-06**: decyzje produktowe, nie błędy.
