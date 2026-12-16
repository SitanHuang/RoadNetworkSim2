"""Rebuild the 2023 reference economy from the BEA summary workbooks.

Only this offline research step requires openpyxl. See docs/markets.md for inputs.
"""
import json
import sys
from collections import defaultdict
from io import BytesIO
from zipfile import ZipFile

from openpyxl import load_workbook

# NIPA 6.4D, thousands of full-time and part-time jobs. Each tuple gives
# the FRED series number N42xxC0A173NBEA, the count and BEA IO code prefixes.
groups = {
    "retail": [(38, 15830, ("44", "45", "4A")), (98, 12175, ("722",))],
    "office": [
        (52, 2986, ("51",)),
        (57, 6723, ("52",)),
        (62, 2485, ("ORE", "532")),
        (65, 10818, ("54",)),
        (69, 2520, ("55",)),
        (70, 9420, ("56",)),
    ],
    "industry": [
        (12, 8133, ("23",)),
        (13, 12842, ("31", "32", "33")),
        (35, 6136, ("42",)),
        (43, 6670, ("48", "49")),
    ],
}
population = 337087  # NIPA B230RC0A052NBEA, thousands


def rows(source):
    return list(load_workbook(source, read_only=True, data_only=True)["2023"].values)


def account(table):
    with ZipFile(sys.argv[1]) as archive:
        name = f"IO{table}_Before_Redefinitions_PRO_1997-2023_Summary.xlsx"
        return rows(BytesIO(archive.read(name)))


def values(table):
    return {(row[0], code): value for row in table[7:] if row[0]
            for code, value in zip(table[5][2:], row[2:])
            if code and isinstance(value, (int, float))}


use, make = account("Use"), account("Make")
purchases, imports = values(use), values(rows(sys.argv[2]))
products = values(make)
industries = use[5][2:73]
commodities = make[5][2:73]
output = dict(zip(industries, use[85][2:73]))
total = dict(zip(commodities, make[78][2:73]))
jobs = {s: sum(n for _, n, _ in entries) for s, entries in groups.items()}
destinations = {"households": ["F010"], "exports": ["F040"]}
for sector, entries in groups.items():
    destinations[sector] = [i for i in industries if any(i.startswith(prefixes)
                           for _, _, prefixes in entries)]

# Convert domestic commodity sales to industry production using each producer's
# share of national supply. Use the jobs/output ratio of the producer group.
result = {}
for sector, entries in groups.items():
    supported = defaultdict(float)
    for _, employees, prefixes in entries:
        producers = [i for i in industries if i.startswith(prefixes)]
        intensity = employees / sum(output[i] for i in producers)
        for c in commodities:
            share = sum(products.get((i, c), 0) for i in producers) / total[c]
            for buyer, codes in destinations.items():
                domestic = sum(purchases.get((c, j), 0) - imports.get((c, j), 0)
                               for j in codes)
                supported[buyer] += domestic * share * intensity
    # The residual includes public demand, investment and sales to sectors
    # outside the three game uses, as well as table rounding.
    supported["other"] = jobs[sector] - sum(supported.values())
    result[sector] = {k: round(n / jobs.get(k, population), 9)
                      for k, n in supported.items()}

print(json.dumps({"population": population, "jobs": jobs, "direct": result}, indent=2))
