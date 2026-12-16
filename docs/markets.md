# Employment and household demand

The reference economy is the United States in 2023. It is used for every map. A national input-output table describes average purchases at observed output levels. It cannot establish the effect of adding one more resident to a particular neighbourhood. No separate estimates have been made for Beijing, Chicago or the fictional towns.

## Employment accounts

[Domestic full-time and part-time employment](https://fred.stlouisfed.org/data/A4202C0A173NBEA) was 161.446 million for a [population](https://fred.stlouisfed.org/data/B230RC0A052NBEA) of 337.087 million. The ratio of 0.479 jobs per resident is used for housing demand. It differs from the 0.55 potential workers per resident used for access, labour supply and street planning. One person can hold several jobs.

The three workplace uses account for 96.738 million jobs. The remaining industries include government, schools and health care. A collective allowance for these jobs enters housing demand without creating trips or changing the occupancy of special buildings.

| Workplace use | Industries included | Jobs per 10,000 residents from all buyers | Direct household purchases | Previous household coefficient |
| --- | --- | ---: | ---: | ---: |
| Shops | Retail trade and food service | 831 | 680 | 1,500 |
| Offices | Information, finance, insurance, real estate, rental, professional, management, administrative and waste services | 1,037 | 150 | 3,200 |
| Industry | Construction, manufacturing, wholesale, transportation and warehousing | 1,002 | 190 | 800 |

The last two columns are jobs per 10,000 residents at the reference household size, before the starting allowance and with all goods available. The old shop coefficient fell to 1,200 with no deliveries. The office group includes firms that sell much of their output to other firms. Its household coefficient alone gives a poor estimate of the need for offices.

### Direct purchases

The [BEA input-output accounts](https://www.bea.gov/industry/input-output-accounts-data) record commodity purchases by the buyer. The corresponding [import matrix](https://www.bea.gov/help/faq/453) is subtracted cell by cell before estimating domestic employment. The same 2023 producer-price classification before redefinitions is used in all three workbooks. Housing services are excluded from office production to avoid treating imputed housing rents as office purchases.

For each commodity, the domestic purchases of each buyer are split among producing industries in proportion to their shares of commodity output from the make table. For each of the twelve producer groups, this amount is multiplied by the group's payroll jobs per dollar of gross output. The resulting jobs are summed by selling sector and divided by the number of residents for personal consumption or by the number of jobs in the buying sector for intermediate purchases.

| Supplier jobs per 100 buyer jobs | Shops buy | Offices buy | Industry buys |
| --- | ---: | ---: | ---: |
| Shops | 1.19 | 4.18 | 3.36 |
| Offices | 7.29 | 33.37 | 12.99 |
| Industry | 3.49 | 5.10 | 23.86 |

The previous rows were `0, 2.5, 2.5`, `18, 0, 18` and `18, 4, 0`. Inputs within the same sector were omitted. These are [direct purchases](https://www.bea.gov/help/faq/32). Suppliers place their own orders as occupancy changes, so applying the total requirements matrix as well would count indirect demand twice.

### Reproduction

The [calibration script](../scripts/calibrate-markets.py) is used only to rebuild [the offline data](../src/economy/us-2023.json). It requires Python and openpyxl. The game and TypeScript build have no Python dependency. Use the [1997–2023 IO archive](https://apps.bea.gov/industry/iTables%20Static%20Files/AllTablesIO.zip) and the [1997–2023 summary import workbook](https://apps.bea.gov/industry/xls/io-annual/ImportMatrices_Before_Redefinitions_SUM_1997-2023.xlsx). The archive must contain the 1997–2023 summary workbooks. A later release may have different names, revisions or classifications.

```sh
python3 scripts/calibrate-markets.py AllTablesIO.zip ImportMatrices_Before_Redefinitions_SUM_1997-2023.xlsx > /tmp/reference.json
diff -u src/economy/us-2023.json /tmp/reference.json
```

The employment counts in the script are in thousands from BEA NIPA table 6.4D. Each series number in the script supplies the two digits after N42 in the corresponding FRED series ID. The population and the household count are separate series. Revisions to any of these inputs should be applied together.

- Shops include [retail](https://fred.stlouisfed.org/series/N4238C0A173NBEA) and [food service](https://fred.stlouisfed.org/series/N4298C0A173NBEA).
- Offices include [information](https://fred.stlouisfed.org/series/N4252C0A173NBEA), [finance](https://fred.stlouisfed.org/series/N4257C0A173NBEA), [real estate](https://fred.stlouisfed.org/series/N4262C0A173NBEA), [professional services](https://fred.stlouisfed.org/series/N4265C0A173NBEA), [management](https://fred.stlouisfed.org/series/N4269C0A173NBEA) and [administrative and waste services](https://fred.stlouisfed.org/series/N4270C0A173NBEA).
- Industry includes [construction](https://fred.stlouisfed.org/series/N4212C0A173NBEA), [manufacturing](https://fred.stlouisfed.org/series/N4213C0A173NBEA), [wholesale](https://fred.stlouisfed.org/series/N4235C0A173NBEA) and [transportation and warehousing](https://fred.stlouisfed.org/series/N4243C0A173NBEA).

## Economic base

The distinction between outside sales and local purchases follows [Moretti's work on local multipliers](https://www.aeaweb.org/articles?id=10.1257/aer.100.2.373). The [opening base](../src/economy/investment.ts) is estimated once at city creation or on first load of an older save. For each sector, opening employment beyond the national mix of household, intermediate and other demand is treated as established specialisation. A large existing office district can therefore have outside clients even if its city contains few households. This inference can also preserve some excess employment in an unbalanced starting city.

At opening, other employment is the shortfall between domestic employment at the reference rate and observed jobs, capped at the national share in omitted sectors. Additional residential land contributes up to 90 reference residents per hectare, limited by built capacity and discounted by that site's access. Held and closed sites are excluded from this extension. Each opening residential footprint is recorded by zone ID. Rebuilding the same zone at a higher density cannot expand its reference area. Deleting a zone and drawing a new one creates a new identity.

The residual after household, intermediate and export purchases includes capital formation, government purchases, sales to omitted sectors and rounding. Half is treated as fixed demand. The other half, national export demand and inherited specialisation form the reference share of investment. The regional pool is twice that amount at the default setting. The local share is estimated by a binary location choice against an outside alternative, a simplified application of [firm location choice under changing connectivity](https://documents1.worldbank.org/curated/en/162481625228973275/pdf/Firm-Productivity-and-Locational-Choice-Evidence-from-Mozambique.pdf#page=15).

For access `a`, productivity `p` and land value index `v`, local odds are `(a / 0.8)² × p² × exp((100 − v) / 200)`. Each site's share is odds divided by one plus odds. The city share is weighted by capacity. Industry access is multiplied by `0.75 + 0.25 × freight access`. Without any site a neutral share of half is displayed as potential demand. With regional competition off the same neutral share applies and explicit sales contracts are disabled. The weights, pool size, neutral share and initial conditions are scenario assumptions.

[Regional contracts](enterprise.md) represent additional sales to explicitly connected markets. In the sector model these enter demand once, without a second multiplier on site occupancy. Investment is measured in supported jobs and does not create a second set of export shipments. The national export component and explicit contracts can overlap in a city whose existing employers already serve those same buyers.

## Housing and migration

The [household model](../src/economy/households.ts) tracks households per resident. The reference is [131.434 million households](https://fred.stlouisfed.org/data/TTLHH) divided by the population. The [2023 median renter housing cost share](https://www.census.gov/newsroom/press-releases/2024/renter-households-cost-burdened-race.html) was 31% and [fourth-quarter rental vacancy](https://www.census.gov/housing/hvs/files/qtr423/Q423press.pdf) was 6.6%. These renter measures are proxies for the entire housing market in the game.

The headship calculation draws on [Federal Reserve research on household formation](https://www.federalreserve.gov/econres/feds/the-long-and-the-short-of-household-formation.htm). The distinction between commuting and moving follows [Monte, Redding and Rossi-Hansberg](https://www.aeaweb.org/articles?id=10.1257/aer.20151507). The following response curves and time scales are game assumptions.

1. Effective dwellings equal reference households per resident times the sum of occupied places and accessible vacancies. Empty places under a hold or in a closed building are excluded. Vacancy `v` is one minus households divided by effective dwellings.
2. The cost share is the city setting times `exp(0.28 × tanh((0.066 − v) / 0.16))`. Let `b` be the result divided by 31%. Higher costs discourage forming separate households. If costs stay constant, households per resident close about 63% of the gap to the reference rate times `b^−0.18` in two development days. A quarter of household spending varies with household count and the remainder with residents.
3. Housing demand per job is `(0.75 + 0.30 × residential access) × b^−0.42 / 0.479`. Residential access is weighted by occupancy. The jobs include local payroll, omitted employment, reachable outside jobs and the small-town allowance. Construction and occupancy are still constrained by [access and available space](growth.md#sector-demand).
4. The net change in residents during each growth step is recorded as migration. Births and deaths are omitted. Household formation among existing residents is the change in households per resident multiplied by the starting population. Direct edits are excluded from both figures. There are no individual tenancy contracts or household moves.

## Long-run checks

Run `node --experimental-strip-types scripts/market-soak.mjs`. Linton and Millbrook develop at 48× with trip generation off so that congestion noise is excluded. After 96 development days, five runs start from the same saved state. The tests compare an unchanged city, a housing cost setting of 45%, investment at 15%, removal of all road gateways and all three changes together. The combined run continues with the original settings and gateways restored.

| City and measure | Day 96 | Control | Cost | Investment | Gateways removed | Combined | Day 168 after restoration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Linton residents | 17,552 | 17,552 | 17,552 | 17,502 | 17,504 | 14,046 | 17,552 |
| Linton jobs | 12,659 | 12,659 | 12,656 | 9,836 | 9,454 | 5,513 | 12,659 |
| Millbrook residents | 15,057 | 15,057 | 15,057 | 15,051 | 15,043 | 10,932 | 15,057 |
| Millbrook jobs | 9,183 | 9,180 | 9,160 | 7,037 | 7,059 | 4,148 | 9,179 |

The middle five columns are measured on day 120. Housing capacity limited both towns before the shock. Higher costs alone reduced the number of households in Linton from 6,901 to 6,541 while resident counts stayed level. The checks establish the response of these two scenarios. They do not validate the behavioural elasticities against observed migration or investment.
