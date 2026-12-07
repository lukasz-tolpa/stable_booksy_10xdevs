---
status: accepted
---

# Jedno konto na osobę, a kim jest w ośrodku, wynika z danych

Dotąd konto miało jedną, niezmienną rolę — jeździec albo instruktor — a konto instruktora powstawało tylko z zaproszenia i należało do jednego ośrodka (ADR-0004). Ta sama osoba bywa jednak po obu stronach: instruktorka trzyma własnego konia w pensjonacie ośrodka, w którym uczy, zmienia ośrodek albo po odejściu chce dalej jeździć. Każdy z tych przypadków kończył się kontem bez wyjścia albo drugim kontem na inny adres e-mail. Zmieniamy więc model: osoba ma jedno konto, a to, czy jest jeźdźcem, pensjonariuszem, instruktorem czy właścicielem, wynika z jej zapisów, koni i powiązań w danym ośrodku, nie z rodzaju konta.

## Considered Options

- **Dwa konta na dwa adresy** (stan z ADR-0004) — odrzucone: to źródło wszystkich ślepych zaułków, a scalanie kont po starcie, na prawdziwych danych, byłoby najdroższym kierunkiem zmiany.
- **Wyjątki przy zachowanych rolach** (przeniesienie konta instruktora do innego ośrodka i pensjonariusz-instruktor we własnym ośrodku) — odrzucone: dwie średnie zmiany, które odtwarzają te same konflikty jako wyjątki i nie obejmują konia w innym ośrodku ani jeźdźca, który zaczyna uczyć.
- **Osobna, samodzielna rejestracja instruktora** — odrzucone: bez zaproszenia takie konto nic nie może, a osoba zmieniająca ośrodek konto już ma.
- **Konto uczące w kilku ośrodkach naraz** — odrzucone na teraz: wymaga wyboru ośrodka w prawie każdej regule i w każdym widoku. W drugim ośrodku osoba jest instruktorem bez konta.
- **Jeden pasek zakładek na wszystko** — odrzucone: osoba po obu stronach miałaby dziewięć zakładek. Jedno konto ma dwie przestrzenie, do jazd i do uczenia.

## Consequences

- Zastępuje w ADR-0004 niezmienną rolę konta, zasadę „kto potrzebuje obu ról, ma dwa konta” i konto instruktora należące do jednego ośrodka. Zostaje: powiązanie konta z instruktorem powstaje wyłącznie z zaproszenia właściciela, ośrodek ma dokładnie jednego właściciela, instruktor bez konta działa jak dotąd.
- Instruktor należy do jednego ośrodka; między ośrodkami przechodzi konto. Konto jest powiązane z najwyżej jednym instruktorem naraz. Zaproszenie przyjmuje konto o adresie zaproszenia — istniejące albo zakładane z linku — a przyjęcie przez konto, które uczy gdzie indziej, po potwierdzeniu odłącza je od tamtego instruktora.
- Osoba sama odłącza konto od instruktora; instruktor zostaje aktywny, bez konta, a o dezaktywacji decyduje właściciel. Odłączenie i dezaktywacja odbierają kontu sloty, uprawnienie do układania grafiku i powiadomienia ośrodka, ale nie samo konto.
- Znika gwarancja, że nikt nie jest po obu stronach jednego zapisu. Zastępuje ją reguła: nikt nie zapisuje się na slot instruktora, z którym powiązane jest jego konto; zapis złożony przed powiązaniem zostaje. Poza tym instruktor jako jeździec jest zwykłym jeźdźcem — w rozliczeniu, podsumowaniu miesiąca, statystykach i katalogu ośrodków — także wtedy, gdy ma uprawnienie do układania grafiku. Każda nowa reguła musi zakładać, że ta sama osoba może być po obu stronach.
- Instruktor powiązany ponownie z inną osobą pokazuje jej swoje dawne sloty z jeźdźcami; pilnuje tego właściciel, nie system.
- Rejestracja ma dwa wejścia: założenie konta i założenie ośrodka. Osobnej rejestracji instruktora nie ma.
- Właściciel jako zwykłe konto osoby jest celem, ale osobnym, ostatnim krokiem z własną decyzją (właściciel jako jeździec we własnym ośrodku, kto jest zapisany jako odwołujący). Do tego czasu ośrodek zakłada konto utworzone w tym celu, osoba z kontem nie założy na nim ośrodka, a właściciel nie przyjmie zaproszenia do innego ośrodka — jego własny zostałby bez nikogo, kto nim zarządza.
- Produkt nie ma jeszcze danych produkcyjnych, więc istniejące konta instruktorów można przenieść albo skasować.
- Częściowo zastąpione przez ADR-0008: nie ma instruktora bez konta, odłączenie konta dezaktywuje instruktora, a instruktor nie przechodzi na inną osobę.
