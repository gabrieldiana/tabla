import { defineSchedule,hourly,registerWorkflows } from '@lovable.dev/workflows-sdk';
import { crmRetention } from './crm-retention';
const schedule=defineSchedule({id:'crm-retention-hourly',workflow:crmRetention,cadence:hourly(),timeZone:'Asia/Yerevan',input:{},overlapPolicy:'skip'});
export default registerWorkflows({workflows:[crmRetention],triggers:[schedule]});
