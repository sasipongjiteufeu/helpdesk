import { DataSource } from 'typeorm';
import { join } from 'path';
import { RepairForm } from './repair_form.entity';
import { RepairFormAgent } from './repair_form_agent.entity';
import { RepairFormVersion } from './repair-form-version.entity';
import { RepairFormEditRequest } from './repair-form-edit-request.entity';
import { UserSignature } from './user-signature.entity';
import { Ticket } from 'src/ticket/entities/ticket.entity';

describe('repair form entity metadata', () => {
  it('builds valid metadata whose column names match the migration', async () => {
    const ds = new DataSource({ type: 'mysql', database: 'metadata_only', entities: [join(__dirname, '../../**/*.entity.ts')] });
    await (ds as any).buildMetadatas(); // throws on a missing primary column
    const cols = (target: Function) => ds.getMetadata(target).columns.map((c) => c.databaseName);

    expect(cols(RepairFormAgent)).toEqual(expect.arrayContaining([
      'id', 'Operator_Name', 'Maintenance_Date', 'Is_Completed', 'Result_Detail', 'Signed_By',
      'Signed_At', 'Signature_File', 'Signature_Mime', 'Signature_Sha256', 'Created_at', 'Updated_at',
    ]));
    expect(cols(RepairForm)).toEqual(expect.arrayContaining([
      'report_id', 'position', 'department', 'Phone_tel', 'teble_tel', 'asset_code', 'Problem_Types',
      'Software_Detail', 'Other_Detail', 'Submitted_At', 'Current_Version', 'RepairFormAgent_ID',
      'Created_at', 'Updated_at',
    ]));
    expect(cols(RepairFormVersion)).toEqual(expect.arrayContaining([
      'id', 'RepairForm_ID', 'Version_No', 'Event', 'Actor_ID', 'Actor_Ref', 'Approved_Request_ID', 'Snapshot',
      'Prev_Hash', 'Content_Hash', 'Created_at',
    ]));
    expect(cols(RepairFormEditRequest)).toEqual(expect.arrayContaining([
      'id', 'RepairForm_ID', 'Requested_By', 'Reason', 'Proposed', 'Status', 'Decided_By',
      'Decision_Note', 'Decided_At', 'Result_Version_No', 'Created_at',
    ]));
    expect(cols(UserSignature)).toEqual(expect.arrayContaining([
      'id', 'User_ID', 'File_Name', 'Mime_Type', 'Sha256', 'Updated_at',
    ]));
    expect(cols(Ticket)).toContain('RepairForm_ID');
  });
});
