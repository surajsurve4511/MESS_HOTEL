import pg from 'pg';import {localConfig} from './local-services-config.mjs';
const c=localConfig();const db=new pg.Client(c.connection);await db.connect();
try{
 await db.query('BEGIN');
 await db.query('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role');
 await db.query('GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role');
 await db.query('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role');
 await db.query('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon,authenticated,service_role');
 await db.query('COMMIT');
 console.log('Local service-role privileges set on the rehearsal database.');
 console.log((await db.query("SELECT count(*) AS applied_migrations FROM local_development.migrations")).rows[0]);
}catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
