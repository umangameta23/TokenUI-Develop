import type { DailyWrapUpDto, TokenDto } from "../types/api";

function escapeXml(val: string | number): string {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

  // Aggregate item-wise sales
  const itemMap = new Map<
    string,
    { name: string; qty: number; revenueMinor: number; orders: number }
  >();

  for (const tok of validTokens) {
    for (const item of tok.items ?? []) {
      const key = item.itemName.trim().toLowerCase();
      const qty = Math.max(1, item.quantity);
      const rev = item.unitPriceMinor * qty;
      const existing = itemMap.get(key) ?? {
        name: item.itemName,
        qty: 0,
        revenueMinor: 0,
        orders: 0,
      };
      existing.qty += qty;
      existing.revenueMinor += rev;
      existing.orders += 1;
      itemMap.set(key, existing);
    }
  }

  const itemRows = Array.from(itemMap.values()).sort(
    (a, b) => b.revenueMinor - a.revenueMinor,
  );

  const totalRevenueMinor =
    wrapUp?.totalAmountMinor ??
    validTokens.reduce((s, t) => s + (t.totalMinor ?? t.subtotalMinor ?? 0), 0);

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Summary">
    <Table>
      <Row><Cell><Data ss:Type="String">Shop / Clinic</Data></Cell><Cell><Data ss:Type="String">${escapeXml(tenantName)}</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">Service Date</Data></Cell><Cell><Data ss:Type="String">${escapeXml(serviceDate)}</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">Total Tokens</Data></Cell><Cell><Data ss:Type="Number">${dayTokens.length}</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">Completed</Data></Cell><Cell><Data ss:Type="Number">${wrapUp?.completedTokens ?? dayTokens.filter((t) => t.status === "DONE").length}</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">Cancelled</Data></Cell><Cell><Data ss:Type="Number">${wrapUp?.cancelledTokens ?? dayTokens.filter((t) => t.status === "CANCELLED").length}</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">Total Sales (INR)</Data></Cell><Cell><Data ss:Type="Number">${(totalRevenueMinor / 100).toFixed(2)}</Data></Cell></Row>
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Item Sales">
    <Table>
      <Row>
        <Cell><Data ss:Type="String">Item Name</Data></Cell>
        <Cell><Data ss:Type="String">Qty Sold</Data></Cell>
        <Cell><Data ss:Type="String">Orders</Data></Cell>
        <Cell><Data ss:Type="String">Sales (INR)</Data></Cell>
      </Row>
      ${itemRows
        .map(
          (r) => `<Row>
        <Cell><Data ss:Type="String">${escapeXml(r.name)}</Data></Cell>
        <Cell><Data ss:Type="Number">${r.qty}</Data></Cell>
        <Cell><Data ss:Type="Number">${r.orders}</Data></Cell>
        <Cell><Data ss:Type="Number">${(r.revenueMinor / 100).toFixed(2)}</Data></Cell>
      </Row>`,
        )
        .join("")}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Tokens">
    <Table>
      <Row>
        <Cell><Data ss:Type="String">Token</Data></Cell>
        <Cell><Data ss:Type="String">Status</Data></Cell>
        <Cell><Data ss:Type="String">Paid</Data></Cell>
        <Cell><Data ss:Type="String">Payment Mode</Data></Cell>
        <Cell><Data ss:Type="String">Total (INR)</Data></Cell>
      </Row>
      ${dayTokens
        .map(
          (t) => `<Row>
        <Cell><Data ss:Type="String">${escapeXml(t.tokenCode)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(t.status)}</Data></Cell>
        <Cell><Data ss:Type="String">${t.isPaid ? "PAID" : "UNPAID"}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(t.paymentMethod ?? "")}</Data></Cell>
        <Cell><Data ss:Type="Number">${((t.totalMinor ?? t.subtotalMinor ?? 0) / 100).toFixed(2)}</Data></Cell>
      </Row>`,
        )
        .join("")}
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
