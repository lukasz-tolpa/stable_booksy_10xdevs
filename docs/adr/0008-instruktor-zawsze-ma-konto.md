---
status: accepted
---

# Instruktor zawsze ma konto, a jego nazwa pochodzi z konta

Dotąd właściciel dodawał instruktora pod wpisaną nazwą, a konto wiązał z nim osobnym zaproszeniem (ADR-0004, ADR-0007). Tworzyło to dwa formularze, nazwę wpisywaną dwa razy (raz przez właściciela, raz przez osobę przy rejestracji) i stan „instruktor bez konta”, który trzeba było obsłużyć w każdej regule. Każde konto ma obowiązkowe imię i nazwisko, więc odwracamy kolejność: właściciel zaprasza adres e-mail, a instruktor powstaje dopiero z przyjęcia zaproszenia i nazywa się tak, jak konto.

## Considered Options

- **Instruktor bez konta jako wyjątek** (jeden formularz z e-mailem i boczna ścieżka „sama nazwa”) — odrzucone: zostawia drugi model instruktora we wszystkich regułach dla rzadkiego przypadku.
- **Nazwa kopiowana przy przyjęciu i potem niezmienna** — odrzucone: konto jest jedynym źródłem nazwy, a kopia rozjeżdża się przy pierwszej zmianie nazwiska.
- **Unikalna nazwa instruktora w ośrodku** — odrzucone: właściciel nie wybiera już nazwy, a dwie osoby mogą się tak samo nazywać.

## Consequences

- Zastępuje w ADR-0007: „instruktor bez konta działa jak dotąd”, „w drugim ośrodku osoba jest instruktorem bez konta” i „po odłączeniu instruktor zostaje aktywny, bez konta”.
- Odłączenie konta (przez osobę albo przez przyjęcie zaproszenia z innego ośrodka) dezaktywuje instruktora. Zostaje w ułożonych dniach i przy dawnych zapisach.
- Zaproszenie konta, które było już instruktorem w tym ośrodku, przywraca tego samego instruktora, aktywnego, z jego historią. Instruktor nie przechodzi na inną osobę, więc znika przypadek „dawne sloty widzi nowa osoba” z ADR-0007.
- Usunięcia konta instruktora się nie odmawia i nie kasuje ono historii ośrodka (ADR-0001). Instruktor staje się nieaktywny jak po odłączeniu, traci powiązanie z kontem, zachowuje nazwę i zostaje w ułożonych dniach oraz przy zapisach; nikt go już nie aktywuje, a nowe konto tej samej osoby jest nowym instruktorem. To jedyny instruktor bez konta, jakiego dopuszcza baza.
- Przed przyjęciem zaproszenia instruktora nie ma: ośrodek widzi zaproszenie oczekujące (adres, ważność), nie układa mu grafiku.
- Produkt nie ma danych produkcyjnych: dane demo budujemy od nowa, z kontem dla każdego instruktora; istniejących instruktorów bez konta nie przenosimy.
