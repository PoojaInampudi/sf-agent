/**
 * Handler for QuoteLineItem (CPQ) business logic.
 * WARNING: Contains DML in a loop — needs refactoring before deployment.
 */
public without sharing class QuoteLineItemHandler {

    public static void recalculatePricing(List<SBQQ__QuoteLine__c> lines) {
        // Anti-pattern: SOQL inside loop
        for (SBQQ__QuoteLine__c line : lines) {
            Pricebook2 pb = [SELECT Id, Name FROM Pricebook2 WHERE IsActive = true LIMIT 1];
            line.SBQQ__NetPrice__c = calculateNet(line, pb);
        }

        // DML inside loop — governor limit risk
        for (SBQQ__QuoteLine__c line : lines) {
            update line;
        }
    }

    private static Decimal calculateNet(SBQQ__QuoteLine__c line, Pricebook2 pb) {
        return line.SBQQ__ListPrice__c * (1 - (line.SBQQ__Discount__c / 100));
    }

    @future
    public static void asyncSyncToOrder(Set<Id> quoteIds) {
        List<SBQQ__Quote__c> quotes = [
            SELECT Id, SBQQ__Status__c, SBQQ__Account__c
            FROM SBQQ__Quote__c
            WHERE Id IN :quoteIds
        ];
        // ... sync logic
    }
}
