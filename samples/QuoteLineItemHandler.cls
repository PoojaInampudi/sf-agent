public without sharing class QuoteLineItemHandler {

    public static void recalculatePricing(List<QuoteLineItem> lines) {
        // Anti-pattern: SOQL inside loop
        for (QuoteLineItem line : lines) {
            Pricebook2 pb = [SELECT Id, Name FROM Pricebook2 WHERE IsActive = true LIMIT 1];
            line.UnitPrice = calculateNet(line, pb);
        }

        // DML inside loop — governor limit risk
        for (QuoteLineItem line : lines) {
            update line;
        }
    }

    private static Decimal calculateNet(QuoteLineItem line, Pricebook2 pb) {
        return line.UnitPrice * (1 - (line.Discount / 100));
    }

    @future
    public static void asyncSyncToOrder(Set<Id> quoteIds) {
        List<Quote> quotes = [
            SELECT Id, Status, AccountId
            FROM Quote
            WHERE Id IN :quoteIds
        ];
    }
}
