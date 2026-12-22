import { PageLayout } from "@/components/PageLayout";
import CreditNoteForm from "@/components/forms/CreditNoteForm";
import { SettlementTabs } from "@/components/SettlementTabs";

const CreditNote = () => {
  return (
    <PageLayout title="Credit Note & Settlement">
      <div className="mx-auto max-w-[1500px]">
        <SettlementTabs><CreditNoteForm /></SettlementTabs>
      </div>
    </PageLayout>
  );
};

export default CreditNote;
