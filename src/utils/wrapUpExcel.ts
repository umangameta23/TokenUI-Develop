import type { DailyWrapUpDto, TokenDto } from "../types/api";

function escapeXml(val: string | number): string {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function downloadWrapUpExcel(params: {
  tenantName: string;
  tenantSlug: string;
  serviceDate: string;
  tokens: TokenDto[];
  wrapUp: DailyWrapUpDto | null;
}) {
  const { tenantName, tenantSlug, serviceDate, tokens, wrapUp } = params;

  const dayTokens = tokens.filter((t) => t.serviceDate === serviceDate);
  const validTokens = dayTokens.filter((t) => t.status !== "CANCELLED");

  const itemMap = new Map<
    string,
    { name: string; qty: number; revenueRupees: number; orders: number }
  >();

  for (const tok of validTokens) {
    for (const item of tok.items ?? []) {
      const key = item.itemName.trim().toLowerCase();
      const qty = Math.max(1, item.quantity);
      const rev = (item.unitPriceMinor * qty) / 100;
      const existing = itemMap.get(key) ?? {
        name: item.itemName,
        qty: 0,
        revenueRupees: 0,
        orders: 0,
      };
      existing.qty += qty;
      existing.revenueRupees += rev;
      existing.orders += 1;
      itemMap.set(key, existing);
    }
  }

  const itemRows = Array.from(itemMap.values()).sort(
    (a, b) => b.revenueRupees - a.revenueRupees,
  );

  const paidRevenueRupees =
    validTokens
      .filter((t) => t.isPaid)
      .reduce((s, t) => s + (t.totalMinor ?? t.subtotalMinor ?? 0), 0) / 100;

  const unpaidRevenueRupees =
    validTokens
      .filter((t) => !t.isPaid)
      .reduce((s, t) => s + (t.totalMinor ?? t.subtotalMinor ?? 0), 0) / 100;

  const totalRevenueRupees =
    (wrapUp?.totalAmountMinor ??
      validTokens.reduce(
        (s, t) => s + (t.totalMinor ?? t.subtotalMinor ?? 0),
        0,
      )) / 100;

  const completedCount =
    wrapUp?.completedTokens ??
    dayTokens.filter((t) => t.status === "DONE").length;
  const cancelledCount =
    wrapUp?.cancelledTokens ??
    dayTokens.filter((t) => t.status === "CANCELLED").length;

  const itemTotalRowIndex = 4 + itemRows.length;

  const itemXmlRows = itemRows
    .map((r, idx) => {
      const stripe = idx % 2 === 0 ? "ZebraAlt" : "ZebraWhite";
      const currStyle = idx % 2 === 0 ? "CurrAlt" : "CurrWhite";
      return `<Row ss:Height="20">
        <Cell ss:StyleID="${stripe}"><Data ss:Type="String">${escapeXml(r.name)}</Data></Cell>
        <Cell ss:StyleID="${stripe}"><Data ss:Type="Number">${r.qty}</Data></Cell>
        <Cell ss:StyleID="${stripe}"><Data ss:Type="Number">${r.orders}</Data></Cell>
        <Cell ss:StyleID="${currStyle}"><Data ss:Type="Number">${r.revenueRupees.toFixed(2)}</Data></Cell>
      </Row>`;
    })
    .join("");

  const tokenXmlRows = dayTokens
    .map((t, idx) => {
      const stripe = idx % 2 === 0 ? "ZebraAlt" : "ZebraWhite";
      const currStyle = idx % 2 === 0 ? "CurrAlt" : "CurrWhite";
      const isDone = t.status === "DONE";
      const isCancelled = t.status === "CANCELLED";
      const statusStyle = isDone
        ? "StatusDone"
        : isCancelled
          ? "StatusCancel"
          : stripe;
      const paidStyle = t.isPaid ? "StatusDone" : "StatusCancel";
      const paymentMode = t.isPaid ? (t.paymentMethod ?? "OFFLINE") : "UNPAID";
      const totalRupees = (
        (t.totalMinor ?? t.subtotalMinor ?? 0) / 100
      ).toFixed(2);

      return `<Row ss:Height="20">
        <Cell ss:StyleID="${stripe}"><Data ss:Type="String">${escapeXml(t.tokenCode)}</Data></Cell>
        <Cell ss:StyleID="${statusStyle}"><Data ss:Type="String">${escapeXml(t.status)}</Data></Cell>
        <Cell ss:StyleID="${paidStyle}"><Data ss:Type="String">${t.isPaid ? "PAID" : "UNPAID"}</Data></Cell>
        <Cell ss:StyleID="${stripe}"><Data ss:Type="String">${escapeXml(paymentMode)}</Data></Cell>
        <Cell ss:StyleID="${currStyle}"><Data ss:Type="Number">${totalRupees}</Data></Cell>
      </Row>`;
    })
    .join("");

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#0F172A"/>
    </Style>
    <Style ss:ID="Banner">
      <Font ss:FontName="Calibri" ss:Size="15" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
      <Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:Indent="1"/>
    </Style>
    <Style ss:ID="TableHeader">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
      <Alignment ss:Vertical="Center"/>
    </Style>
    <Style ss:ID="SummaryLabel">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#1F4E78"/>
      <Interior ss:Color="#D9EAF7" ss:Pattern="Solid"/>
      <Alignment ss:Vertical="Center"/>
    </Style>
    <Style ss:ID="SummaryValue">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#0F172A"/>
      <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
      <Alignment ss:Vertical="Center"/>
    </Style>
    <Style ss:ID="SummaryCurr">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Color="#0F172A"/>
      <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="₹#,##0.00"/>
    </Style>
    <Style ss:ID="SummaryDone">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#166534"/>
      <Interior ss:Color="#E2F0D9" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="SummaryCancel">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#9A3412"/>
      <Interior ss:Color="#FCE4D6" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="SummaryTotalLabel">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="SummaryTotalCurr">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="₹#,##0.00"/>
    </Style>
    <Style ss:ID="ZebraAlt">
      <Interior ss:Color="#F4F7FB" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="ZebraWhite">
      <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="CurrAlt">
      <Interior ss:Color="#F4F7FB" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="₹#,##0.00"/>
    </Style>
    <Style ss:ID="CurrWhite">
      <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="₹#,##0.00"/>
    </Style>
    <Style ss:ID="StatusDone">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#166534"/>
      <Interior ss:Color="#E2F0D9" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="StatusCancel">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#9A3412"/>
      <Interior ss:Color="#FCE4D6" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="TotalRow">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="TotalCurr">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1F4E78" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="₹#,##0.00"/>
    </Style>
  </Styles>

  <Worksheet ss:Name="Summary">
    <Table>
      <Column ss:Width="26"/>
      <Column ss:Width="28"/>
      <Row ss:Height="30">
        <Cell ss:MergeAcross="1" ss:StyleID="Banner"><Data ss:Type="String">DAILY BUSINESS REPORT</Data></Cell>
      </Row>
      <Row ss:Height="10"/>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Shop / Clinic</Data></Cell>
        <Cell ss:StyleID="SummaryValue"><Data ss:Type="String">${escapeXml(tenantName)}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Service Date</Data></Cell>
        <Cell ss:StyleID="SummaryValue"><Data ss:Type="String">${escapeXml(formatDisplayDate(serviceDate))}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Total Tokens</Data></Cell>
        <Cell ss:StyleID="SummaryValue"><Data ss:Type="Number">${dayTokens.length}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Completed</Data></Cell>
        <Cell ss:StyleID="SummaryDone"><Data ss:Type="Number">${completedCount}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Cancelled</Data></Cell>
        <Cell ss:StyleID="SummaryCancel"><Data ss:Type="Number">${cancelledCount}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Paid Sales (INR)</Data></Cell>
        <Cell ss:StyleID="SummaryCurr"><Data ss:Type="Number">${paidRevenueRupees.toFixed(2)}</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="SummaryLabel"><Data ss:Type="String">Unpaid / Pending (INR)</Data></Cell>
        <Cell ss:StyleID="SummaryCurr"><Data ss:Type="Number">${unpaidRevenueRupees.toFixed(2)}</Data></Cell>
      </Row>
      <Row ss:Height="24">
        <Cell ss:StyleID="SummaryTotalLabel"><Data ss:Type="String">Total Sales (INR)</Data></Cell>
        <Cell ss:StyleID="SummaryTotalCurr"><Data ss:Type="Number">${totalRevenueRupees.toFixed(2)}</Data></Cell>
      </Row>
    </Table>
  </Worksheet>

  <Worksheet ss:Name="Item Sales">
    <Table>
      <Column ss:Width="28"/>
      <Column ss:Width="14"/>
      <Column ss:Width="14"/>
      <Column ss:Width="18"/>
      <Row ss:Height="30">
        <Cell ss:MergeAcross="3" ss:StyleID="Banner"><Data ss:Type="String">ITEM SALES REPORT</Data></Cell>
      </Row>
      <Row ss:Height="10"/>
      <Row ss:Height="24">
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Item Name</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Qty Sold</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Orders</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Sales (INR)</Data></Cell>
      </Row>
      ${itemXmlRows}
      ${
        itemRows.length > 0
          ? `<Row ss:Height="24">
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String">TOTAL</Data></Cell>
        <Cell ss:StyleID="TotalRow" ss:Formula="=SUM(B4:B${itemTotalRowIndex - 1})"><Data ss:Type="Number">0</Data></Cell>
        <Cell ss:StyleID="TotalRow" ss:Formula="=SUM(C4:C${itemTotalRowIndex - 1})"><Data ss:Type="Number">0</Data></Cell>
        <Cell ss:StyleID="TotalCurr" ss:Formula="=SUM(D4:D${itemTotalRowIndex - 1})"><Data ss:Type="Number">0</Data></Cell>
      </Row>`
          : ""
      }
    </Table>
  </Worksheet>

  <Worksheet ss:Name="Tokens">
    <Table>
      <Column ss:Width="14"/>
      <Column ss:Width="14"/>
      <Column ss:Width="12"/>
      <Column ss:Width="18"/>
      <Column ss:Width="18"/>
      <Row ss:Height="30">
        <Cell ss:MergeAcross="4" ss:StyleID="Banner"><Data ss:Type="String">TOKEN DETAILS</Data></Cell>
      </Row>
      <Row ss:Height="10"/>
      <Row ss:Height="24">
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Token</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Status</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Paid</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Payment Mode</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Total (INR)</Data></Cell>
      </Row>
      ${tokenXmlRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${tenantSlug}-${serviceDate}-wrapup.xls`;
  a.click();
  URL.revokeObjectURL(url);
}
