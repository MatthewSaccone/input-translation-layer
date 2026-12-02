import test from 'node:test';
import assert from 'node:assert/strict';
import {previousLocationsMarkup} from '../platform/experiment-results.js';
import {packageMarkup} from '../platform/managed-packages.js';

test('other location history is read-only and escapes metadata and notes',()=>{
 const html=previousLocationsMarkup({truncated:true,collections:[{collection_number:1,records:[{run_id:'<script>',saved_inventory:null,administrative_review:{label:'metadata_reviewed',revision:1,note:'<img onerror=evil>'}}]}]});
 assert.match(html,/Read-only/);assert.match(html,/History limited/);assert.match(html,/Current availability unknown/);assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img onerror=evil&gt;/);assert.doesNotMatch(html,/<form|<button|<script|<img/);
});
test('package cards distinguish preference from current selected location',()=>{
 const html=packageMarkup({name:'Fixture',location_preference:'managed_local',location_mode:'legacy_existing'});
 assert.match(html,/Location preference \(next launch\)/);assert.match(html,/managed local/);assert.match(html,/legacy existing/);
});
