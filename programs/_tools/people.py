"""22 invented people for each program. Every name starts with SAMPLE, every phone number is a 555 number."""

FIRST_PT = "ANITA BRUNO CELINA DAVI ELISA FABIO GILDA HEITOR IVONE JORDAO KATIA LAURO MIRELA NADIR OLIVIA PLINIO QUITERIA RENAN SONIA TADEU URSULA VITOR".split()
LAST_PT = "ABACATE BANANEIRA CAMBUCI DAMASCO EUCALIPTO FIGUEIRA GOIABEIRA HORTENSIA IPEZEIRO JABUTICABA KIWIZEIRO LARANJAL MANGUEIRA NABAL OLIVAL PITOMBA QUARESMAL ROMAZEIRA SERINGAL TAMAREIRA UMBUZEIRO VIDEIRAL".split()
CITIES = [("CAMPINAS", "SP", "13010000"), ("RECIFE", "PE", "50010000"), ("CURITIBA", "PR", "80010000"), ("SALVADOR", "BA", "40010000")]
FIRST_IN = "Anil Bhavna Chitra Dinesh Esha Farid Gita Harish Indira Jatin Kavita Lalit Meena Naveen Omana Pankaj Rekha Sanjay Tara Uday Varsha Yusuf".split()
LAST_IN = "Mango Banyan Cashew Durian Ebony Figtree Guava Henna Indigo Jasmine Kadamba Lotus Mulberry Neem Olive Peepal Rosewood Sandal Tamarind Umbra Vetiver Yew".split()


def sccv(i):
    city, state, post = CITIES[i % 4]
    return {
        "name": f"SAMPLE, {FIRST_PT[i]} {LAST_PT[i]}", "address": f"RUA DO EXEMPLO, {100 + i}", "city": city, "postcode": post, "state": state,
        "phone": f"0019555{100 + i:04d}", "rg": f"{111222300 + i}{i % 10}", "cic": f"{11122233300 + i:011d}{i:03d}",
        "birthday": f"{1 + i:02d}{1 + i % 12:02d}{55 + i}", "today": "", "group": "N",
    }


def alankar(i):
    return {
        "name": f"SAMPLE, {FIRST_IN[i]} {LAST_IN[i]}", "address": f"{10 + i} Example Road", "address2": "Sample Nagar", "address3": "", "place": "ADYAR",
        "city": "CHENNAI", "pincode": "600020", "phone": f"044-555{100 + i:04d}", "fax": "", "desc": "FRIEND",
    }


def camera3(i):
    city, state, post = CITIES[i % 4]
    nine = f"{111222300 + i}"
    return {
        "name": f"SAMPLE, {FIRST_PT[i]} {LAST_PT[i]}", "number": "", "address": f"RUA DO EXEMPLO, {100 + i}", "district": "CENTRO", "city": city,
        "state": state, "postcode": post[:5], "phone": f"555{100 + i:04d}", "cpf": nine + check_digits(nine), "id": f"{1000 + i}",
        "birthday": f"{1 + i:02d}{1 + i % 12:02d}{55 + i}", "dep1": "", "dep2": "", "dep3": "", "dep4": "",
    }


def fluxo(i):
    """The first account is the program's own "Conta do Caixa": it asks only for the money and the day."""
    return {
        "number": str(i + 1), "account": f"SAMPLE BANCO {LAST_PT[i]}", "agency": str(100 + i), "opening": f"{1000 * i + 500},{4 * i:02d}",
        "now": f"{900 * i + 500},{3 * i:02d}", "since": f"{1 + i:02d}/{1 + i % 12:02d}/{2001 + i}",
    }


def check_digits(nine):
    """The two last digits of a Brazilian tax number. The program refuses a wrong pair."""
    d = [int(c) for c in nine]
    for _ in range(2):
        left = sum(n * w for n, w in zip(d, range(len(d) + 1, 1, -1))) * 10 % 11
        d.append(0 if left == 10 else left)
    return "".join(map(str, d[9:]))
