// Two endpoints used while building the engine. Simulated legacy code.
export const steps = [
  { date: "2023-03-14T10:00:00Z", message: "Add annual tax report and nightly jobs",
    methods: [["app/Controllers/Reports.php", `
    /**
     * Tax collected per tax code for one calendar year, as CSV.
     */
    public function getAnnualTax(): ResponseInterface
    {
        $year = (int) ($this->request->getGet('year') ?? date('Y') - 1);
        $rows = db_connect()->table('sales_taxes')
            ->select('tax_group, SUM(sale_tax_amount) AS total')
            ->join('sales', 'sales.sale_id = sales_taxes.sale_id')
            ->where('YEAR(sale_time)', $year)
            ->groupBy('tax_group')
            ->get()->getResultArray();
        $csv = "tax_group,total\\n";
        foreach ($rows as $row) {
            $csv .= $row['tax_group'] . ',' . $row['total'] . "\\n";
        }

        return $this->response->setContentType('text/csv')->setBody($csv);
    }`]],
    files: {
      "ops/crontab": `
# Shop server jobs. Installed with: crontab ops/crontab
SHELL=/bin/bash
APP=/srv/shop

# m  h  dom mon dow  command
15  2  *   *   *    $APP/ops/bin/backup-db.sh
0   4  *   *   0    $APP/ops/bin/rotate-logs.sh
30  5  2   1   *    $APP/ops/bin/fetch.sh reports annualTax > /srv/exports/tax-latest.csv
`,
      "ops/bin/fetch.sh": `
#!/bin/bash
# Usage: fetch.sh <area> <name>. Logs in as the service account and prints the response.
set -euo pipefail
JAR=$(mktemp)
trap 'rm -f "$JAR"' EXIT
curl -fsS -c "$JAR" -d "username=$SHOP_USER" -d "password=$SHOP_PASS" "$SHOP_URL/login" > /dev/null
curl -fsS -b "$JAR" "$SHOP_URL/$1/$2"
`,
      "ops/bin/backup-db.sh": `
#!/bin/bash
set -euo pipefail
mysqldump --single-transaction ospos | gzip > "/srv/backup/ospos-$(date +%u).sql.gz"
`,
      "ops/bin/rotate-logs.sh": `
#!/bin/bash
find /srv/shop/writable/logs -name 'log-*.log' -mtime +30 -delete
`,
    } },
  { date: "2023-06-02T10:00:00Z", message: "Expenses: add old spreadsheet layout export",
    methods: [["app/Controllers/Expenses.php", `
    /**
     * Expenses in the column order of the 2019 spreadsheet.
     */
    public function getSheetLayout(): ResponseInterface
    {
        $rows = db_connect()->table('expenses')
            ->select('date, supplier_tax_code, amount, description')
            ->where('deleted', 0)
            ->orderBy('date')
            ->get()->getResultArray();

        return $this->response->setJSON($rows);
    }`]] },
];
