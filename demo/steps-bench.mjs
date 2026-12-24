// The 20 benchmark endpoints as simulated legacy commits. Two of them (annualTax,
// sheetLayout) were also used while building the engine; the other 18 were not.
import { steps as dev } from "./steps-dev.mjs";
const C = n => `app/Controllers/${n}.php`;
const json = (verb, name, doc, table, select, extra = "") => `
    /**
     * ${doc}
     */
    public function ${verb}${name}(): ResponseInterface
    {
        $rows = db_connect()->table('${table}')
            ->select('${select}')${extra}
            ->get()->getResultArray();

        return $this->response->setJSON($rows);
    }`;
const REBATE = json("get", "RebateStatement", "Quantities received per supplier, for rebate claims.", "receivings", "supplier_id, COUNT(*) AS deliveries", "\n            ->groupBy('supplier_id')");
const ROTA = json("get", "RotaExport", "Staff list in the layout of the paper rota.", "employees", "username, person_id", "\n            ->where('deleted', 0)");
const annual = structuredClone(dev[0]);
annual.edits = [["app/Config/ReportPermissions.php", "        'get_detailed_sales'        => 'reports_sales',\n", "        'annualtax'                 => 'reports_taxes',\n        'get_detailed_sales'        => 'reports_sales',\n"]];

export const steps = [
  annual, dev[1],
  { date: "2023-07-11T10:00:00Z", message: "Stock valuation for the quarterly accounts",
    methods: [[C("Items"), json("get", "StockValuation", "Stock on hand at cost price.", "items", "item_id, name, cost_price", "\n            ->where('deleted', 0)")],
      [C("Items"), json("get", "LegacyLabels", "Label data for the first label printer.", "items", "item_id, name, unit_price")]],
    files: { "ops/crontab": `
# Shop server jobs. Installed with: crontab ops/crontab
SHELL=/bin/bash
APP=/srv/shop
SHOP_URL=https://shop.example.test

# m  h  dom mon dow  command
15  2  *   *   *    $APP/ops/bin/backup-db.sh
0   4  *   *   0    $APP/ops/bin/rotate-logs.sh
30  5  2   1   *    $APP/ops/bin/fetch.sh reports annualTax > /srv/exports/tax-latest.csv
45  5  1   1,4,7,10 *  curl -fsS -b /srv/shop/ops/session.jar "$SHOP_URL/items/stockValuation" > /srv/exports/stock-value.json
# Label printer was replaced in May 2024.
#0  6  *   *   1    $APP/ops/bin/fetch.sh items legacyLabels > /srv/exports/labels.json
*/10 * *   *   *    php $APP/ops/worker/worker.php
` } },
  { date: "2023-09-05T10:00:00Z", message: "Background worker for longer jobs",
    methods: [[C("Receivings"), `
    /**
     * Marks the current stock period as closed.
     */
    public function postClosePeriod(): ResponseInterface
    {
        $total = db_connect()->table('receivings')->countAllResults();
        log_message('info', 'Stock period closed with ' . $total . ' receivings');

        return $this->response->setJSON(['success' => true, 'receivings' => $total]);
    }`], [C("Customers"), `
    /**
     * Queues a text message to every customer with a phone number.
     */
    public function postSmsBlast(): ResponseInterface
    {
        $count = db_connect()->table('people')->where('phone_number !=', '')->countAllResults();

        return $this->response->setJSON(['success' => true, 'queued' => $count]);
    }`]],
    files: { "ops/worker/jobs.php": `
<?php

// Job name => where it goes. "months" lists the months a job is due, on the first day.
return [
    'stock.close' => ['area' => 'receivings', 'verb' => 'close', 'noun' => 'Period', 'months' => [1, 7], 'enabled' => true],
    'promo.sms'   => ['area' => 'customers', 'verb' => 'sms', 'noun' => 'Blast', 'months' => [11], 'enabled' => false], // SMS contract ended in 2024
];
`, "ops/worker/worker.php": `
<?php

// Runs every ten minutes from cron. Posts each due job to the shop once.
$jobs  = require __DIR__ . '/jobs.php';
$shop  = rtrim(getenv('SHOP_URL'), '/');
$state = '/srv/shop/writable/worker-' . date('Y-m') . '.done';
$done  = is_file($state) ? file($state, FILE_IGNORE_NEW_LINES) : [];

foreach ($jobs as $name => $job) {
    if (! $job['enabled'] || in_array($name, $done, true)) {
        continue;
    }
    if (date('j') !== '1' || ! in_array((int) date('n'), $job['months'], true)) {
        continue;
    }

    $url = $shop . '/' . $job['area'] . '/' . $job['verb'] . $job['noun'];
    if (request($url, formToken($shop)) === 200) {
        file_put_contents($state, $name . PHP_EOL, FILE_APPEND);
    }
}

function request(string $url, ?string $token, ?string &$body = null): int
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_COOKIEFILE => '/srv/shop/ops/session.jar', CURLOPT_RETURNTRANSFER => true]);
    if ($token !== null) {
        curl_setopt_array($ch, [CURLOPT_POSTFIELDS => '', CURLOPT_HTTPHEADER => ['X-CSRF-TOKEN: ' . $token]]);
    }
    $body = curl_exec($ch);

    return curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
}

/** The shop refuses a POST without the token it puts in its own forms. */
function formToken(string $shop): string
{
    request($shop . '/home/changePassword', null, $html);
    preg_match('/name="csrf_ospos_v4" value="([^"]+)"/', (string) $html, $m);

    return $m[1] ?? '';
}
` } },
  { date: "2023-10-17T10:00:00Z", message: "Year-end links on the company settings page",
    methods: [[C("Customers"), json("get", "LedgerExport", "Customer balances for the accountant.", "customers", "person_id, company_name, discount")],
      [C("Suppliers"), json("get", "LedgerExport", "Supplier balances for the accountant.", "suppliers", "person_id, company_name")]],
    edits: [["app/Views/configs/info_config.php", "<?= form_open('config/saveInfo/'", "<?= view('partial/year_end_links') ?>\n\n<?= form_open('config/saveInfo/'"]],
    files: { "app/Views/partial/year_end_links.php": `
<?php
// Downloads the accountant asks for once the year is closed.
$downloads = ['customers' => 'Customer balances'];
$what      = 'ledger';
$mode      = 'export';
?>
<ul class="list-inline" id="year_end_links">
<?php foreach ($downloads as $area => $title): ?>
    <li><a href="<?= site_url($area . '/' . $what . ucfirst($mode)) ?>"><?= esc($title) ?></a></li>
<?php endforeach ?>
</ul>
` } },
  { date: "2023-11-08T10:00:00Z", message: "Gift card messages",
    methods: [[C("Giftcards"), `
    /**
     * Shows the remaining value of one gift card.
     */
    public function getBalanceCard(string $number = ''): ResponseInterface
    {
        $row = db_connect()->table('giftcards')
            ->select('giftcard_number, value')
            ->where('giftcard_number', $number)
            ->get()->getRowArray();

        return $this->response->setJSON($row ?? []);
    }`], [C("Giftcards"), json("get", "PrintBatch", "Gift cards for the print shop.", "giftcards", "giftcard_number, value")]],
    files: { "app/Database/content/message_templates.sql": `
-- Customer messages. Marketing loads this file and sends each message on its date.
INSERT INTO ospos_message_templates (name, send_on, module, page, body) VALUES
('birthday', 'daily', 'home', '', '<p>Happy birthday, {{first_name}}. Show this message in the shop for 10% off.</p>'),
('giftcard_reminder', 'every 1 December', 'giftcards', 'balance', '<p>Your gift card is still waiting.</p><p><a href="{{shop_url}}/{{module}}/{{page}}Card/{{giftcard_number}}">See what is left on it</a></p>');
`, "app/Views/giftcards/print_batch.php": `
<div id="print_batch">
    <a class="btn btn-info" href="<?= site_url('giftcards/printBatch') ?>">Send batch to print shop</a>
</div>
` } },
  { date: "2024-01-22T10:00:00Z", message: "Handheld stocktake app and till bridge",
    methods: [[C("Items"), `
    /**
     * Receives counted quantities.
     */
    public function postCountUpload(): ResponseInterface
    {
        $lines = $this->request->getJSON(true) ?? [];
        log_message('info', 'Stock count received: ' . count($lines) . ' lines');

        return $this->response->setJSON(['success' => true, 'lines' => count($lines)]);
    }`], [C("Cashups"), `
    /**
     * Receives closing totals from a till.
     */
    public function postImportTill(): ResponseInterface
    {
        $totals = $this->request->getJSON(true) ?? [];

        return $this->response->setJSON(['success' => true, 'tills' => count($totals)]);
    }`]],
    files: { "clients/stocktake-android/README.md": `
# Stocktake app 2.3

Installed on the four warehouse scanners (Android 5, no longer updated). Used for the full stock count on the last weekend of June.
`, "clients/stocktake-android/src/ShopApi.java": `
package test.example.stocktake;

public final class ShopApi {
    private static final String ITEMS = "items";

    private final String base;

    public ShopApi(String base) {
        this.base = base;
    }

    private String url(String area, String action) {
        return base + "/" + area + "/" + action;
    }

    /** Sends the finished count. Http signs in and adds the form token to every post. */
    public int sendCount(String json) throws java.io.IOException {
        return Http.post(url(ITEMS, "countUpload"), json);
    }

    public String findItem(String barcode) throws java.io.IOException {
        return Http.get(url(ITEMS, "suggest") + "?term=" + barcode);
    }
}
`, "clients/till-bridge/README.md": `
# Till bridge 1.0

Decommissioned in May 2024 when the last of the old tills was scrapped. Source kept for reference only. Nothing runs it.
`, "clients/till-bridge/bridge.py": `
import json
import sys
import urllib.request

SHOP = sys.argv[1]


def send(totals):
    req = urllib.request.Request(SHOP + "/cashups/importTill", json.dumps(totals).encode(), method="POST")
    return urllib.request.urlopen(req).status
` } },
  { date: "2024-03-04T10:00:00Z", message: "Cash-up year close, sales digest and fax sheet",
    methods: [[C("Cashups"), json("get", "YearClose", "Cash-up totals for the financial year.", "cash_up", "cashup_id, closed_amount_total")],
      [C("Sales"), json("get", "DailyDigest", "Sales of the day in short form.", "sales", "sale_id, sale_time")],
      [C("Customers"), json("get", "FaxSheet", "Customer contact sheet.", "people", "first_name, last_name, phone_number")]],
    files: { "docs/runbooks/year-end.md": `
# Closing the year

Done by the finance lead in the first week of April.

1. Check that every till has a closed cash-up for 31 March.
2. Open \`/cashups/yearClose\` while signed in and save the result as \`cashups-<year>.json\` in the finance folder.
3. Email the file to the accountant.
`, "docs/runbooks/daily.md": `
# Daily checks

1. Look at the backup from last night in \`/srv/backup\`.
2. Check that each till has a cash-up.

The morning digest (\`/sales/dailyDigest\`) was stopped in August 2024. Managers use the sales report instead.
` } },
  { date: "2024-04-16T10:00:00Z", message: "Supplier rebate statement and staff rota export",
    methods: [[C("Suppliers"), REBATE], [C("Employees"), ROTA]] },
  { date: "2024-05-20T10:00:00Z", message: "Price tag sheet, rate sheet and pallet list",
    methods: [[C("Items"), json("get", "PriceTagSheet", "Price tags, eight to a page.", "items", "name, unit_price")],
      [C("Taxes"), json("get", "RateSheet", "Tax rates as a flat list.", "tax_rates", "tax_rate_id, tax_rate")],
      [C("Receivings"), json("get", "PalletList", "Deliveries by pallet.", "receivings", "receiving_id, reference")]],
    files: { "tests/Controllers/ItemsPriceTagSheetTest.php": `
<?php

namespace Tests\\Controllers;

use CodeIgniter\\Test\\CIUnitTestCase;
use CodeIgniter\\Test\\FeatureTestTrait;

class ItemsPriceTagSheetTest extends CIUnitTestCase
{
    use FeatureTestTrait;

    public function testNeedsLogin(): void
    {
        $this->get('items/priceTagSheet')->assertRedirect();
    }
}
` } },
  { date: "2025-02-10T10:00:00Z", message: "Remove unused supplier and staff exports",
    edits: [[C("Suppliers"), "\n\n" + REBATE.replace(/^\n+/, ""), ""], [C("Employees"), "\n\n" + ROTA.replace(/^\n+/, ""), ""]] },
  { date: "2025-06-17T10:00:00Z", message: "Restore supplier rebate statement\n\nNorthfield Wholesale download it each June to work out our rebate. Their request failed\nthis week and the claim was held up. It is not used the rest of the year.",
    methods: [[C("Suppliers"), REBATE]] },
  { date: "2025-07-02T10:00:00Z", message: "Bring back staff rota export for the summer rota\n\nOnly until the HR system goes live in September 2025. After that nobody needs it.",
    methods: [[C("Employees"), ROTA]] },
];
