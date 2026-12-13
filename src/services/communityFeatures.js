'use strict';
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder,
  TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits
} = require('discord.js');
const { getDb } = require('../database/db');
const { hasQcAdminRole } = require('../utils/permissions');
const db=()=>getDb();
const now=()=>Date.now();
const esc=s=>String(s||'').slice(0,1000);
function admin(i){ return hasQcAdminRole(i.member) || i.memberPermissions?.has(PermissionFlagsBits.ManageGuild); }
function modal(id,title,fields){const m=new ModalBuilder().setCustomId(id).setTitle(title); for(const [key,label,style,max] of fields){m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(key).setLabel(label).setStyle(style||TextInputStyle.Short).setRequired(key!=='duration').setMaxLength(max||500)));} return m;}
function actionEmbed(action,user,mod,reason,caseId,duration){return new EmbedBuilder().setColor('#09090B').setTitle('REPSCORE.EU × MODERATION').addFields(
 {name:'Action',value:action,inline:true},{name:'User',value:`<@${user}>`,inline:true},{name:'Moderator',value:`<@${mod}>`,inline:true},
 {name:'{Powód} / Reason',value:esc(reason)||'No reason provided'},{name:'Duration',value:duration||'N/A',inline:true},
 {name:'Date',value:new Date().toISOString(),inline:true},{name:'Case ID',value:String(caseId),inline:true}).setFooter({text:'Repscore.eu'});}
async function publish(i,embed,users=[]){await i.channel.send({embeds:[embed],allowedMentions:{parse:[],users:[...new Set([i.user.id,...users])]}});}
function panelEmbed(title,desc){return new EmbedBuilder().setColor('#09090B').setTitle(title).setDescription(desc).setFooter({text:'Repscore.eu'});}
async function executeCommand(i){
 const name=i.commandName;
 if(name==='moderation_panel'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const row=new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('mod:new:WARNING').setLabel('Give Warning').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId('mod:new:MUTE').setLabel('Mute User').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId('mod:new:BAN').setLabel('Ban User').setStyle(ButtonStyle.Danger),
   new ButtonBuilder().setCustomId('mod:remove').setLabel('Remove Punishment').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId('mod:history').setLabel('User History').setStyle(ButtonStyle.Secondary));
  return i.reply({embeds:[panelEmbed('REPSCORE.EU × MODERATION','Manage warnings, timeouts, bans and moderation history.')],components:[row]});
 }
 if(name==='verify_panel'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const channel=i.options.getChannel('channel',true), role=i.options.getRole('role',true);
  db().prepare(`INSERT INTO verification_configs(guild_id,channel_id,role_id,enabled,updated_at) VALUES(?,?,?,1,?)
   ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id,role_id=excluded.role_id,enabled=1,updated_at=excluded.updated_at`)
   .run(i.guildId,channel.id,role.id,now());
  const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verify:start').setLabel('Verify').setStyle(ButtonStyle.Success));
  await channel.send({embeds:[panelEmbed('REPSCORE.EU × VERIFICATION','Click Verify and solve the math challenge to receive access.')],components:[row]});
  return i.reply({content:`Panel opublikowany w ${channel}. Rola: ${role}.`,ephemeral:true});
 }
 if(name==='welcome_panel'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const channel=i.options.getChannel('channel',true), enabled=i.options.getBoolean('enabled') ?? true;
  db().prepare(`INSERT INTO welcome_configs(guild_id,channel_id,enabled,updated_at) VALUES(?,?,?,?)
   ON CONFLICT(guild_id) DO UPDATE SET channel_id=excluded.channel_id,enabled=excluded.enabled,updated_at=excluded.updated_at`)
   .run(i.guildId,channel.id,enabled?1:0,now());
  const row=new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('welcome:edit').setLabel('Edit welcome text').setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId('welcome:preview').setLabel('Preview').setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId('welcome:toggle').setLabel(enabled?'Disable':'Enable').setStyle(ButtonStyle.Danger));
  return i.reply({embeds:[panelEmbed('REPSCORE.EU × WELCOME',`Channel: ${channel}\\nStatus: ${enabled?'ON':'OFF'}\\nPlaceholders: {user}, {server}, {count}`)],components:[row]});
 }
 if(name==='embed'){
  const title=i.options.getString('title'), description=i.options.getString('description'), color=i.options.getString('color')||'#09090B';
  const e=new EmbedBuilder().setColor(color).setTitle(title||'Repscore.eu').setDescription(description||'');
  const row=new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId(`embed:send:${i.user.id}`).setLabel('Send').setStyle(ButtonStyle.Success),
   new ButtonBuilder().setCustomId(`embed:cancel:${i.user.id}`).setLabel('Cancel').setStyle(ButtonStyle.Secondary));
  return i.reply({embeds:[e],components:[row]});
 }
}
async function component(i){
 const id=i.customId;
 if(id.startsWith('mod:')){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  if(id.startsWith('mod:new:')) return i.showModal(modal(`mod:submit:${id.split(':')[2]}`,'Moderation action',[
   ['user','Target user ID'],['reason','Reason',TextInputStyle.Paragraph],['duration','Duration (e.g. 10m, 1h, 7d)']]));
  if(id==='mod:remove')return i.showModal(modal('mod:remove-submit','Remove punishment',[['case','Case ID'],['reason','Removal reason',TextInputStyle.Paragraph]]));
  if(id==='mod:history')return i.showModal(modal('mod:history-submit','User moderation history',[['user','User ID']]));
 }
 if(id==='verify:start'){
  const cfg=db().prepare('SELECT * FROM verification_configs WHERE guild_id=? AND enabled=1').get(i.guildId);
  if(!cfg)return i.reply({content:'Verification is not configured.',ephemeral:true});
  const a=2+Math.floor(Math.random()*9),b=1+Math.floor(Math.random()*9),op=['+','-','×'][Math.floor(Math.random()*3)];
  const answer=op==='+'?a+b:op==='-'?a-b:a*b;
  const token=`${i.user.id}:${now()}`;
  challenges.set(token,{answer,roleId:cfg.role_id,guildId:i.guildId,userId:i.user.id,expires:now()+120000});
  return i.showModal(modal(`verify:answer:${token}`,'Verification challenge',[[ 'answer',`${a} ${op} ${b} = ?`]]));
 }
 if(id==='welcome:edit'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  return i.showModal(modal('welcome:save','Welcome embed settings',[
   ['title','Embed title'],['description','Text ({user}, {server}, {count})',TextInputStyle.Paragraph],
   ['color','Color HEX e.g. #09090B'],['footer','Footer']]));
 }
 if(id==='welcome:preview'||id==='welcome:toggle'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const cfg=db().prepare('SELECT * FROM welcome_configs WHERE guild_id=?').get(i.guildId);
  if(!cfg)return i.reply({content:'Configure a channel first using /Welcome_panel.',ephemeral:true});
  if(id==='welcome:toggle'){db().prepare('UPDATE welcome_configs SET enabled=?,updated_at=? WHERE guild_id=?').run(cfg.enabled?0:1,now(),i.guildId);return i.reply({content:`Welcome ${cfg.enabled?'disabled':'enabled'}.`,ephemeral:true});}
  const e=welcomeEmbed(cfg,{user:i.user, guild:i.guild, count:i.guild.memberCount});
  return i.reply({embeds:[e],ephemeral:true});
 }
 if(id.startsWith('embed:cancel:')){if(id.split(':')[2]!==i.user.id)return i.reply({content:'Only the creator can cancel this embed.',ephemeral:true});return i.update({content:'Embed cancelled.',embeds:[],components:[]});}
 if(id.startsWith('embed:send:')){if(id.split(':')[2]!==i.user.id)return i.reply({content:'Only the creator can publish this embed.',ephemeral:true});return i.update({content:'Embed published above.',components:[]});}
}
const challenges=new Map();
function welcomeEmbed(cfg,member){
 const user=member.user||member;
 const text=(cfg.description||'Welcome {user} to {server}! You are the {count}th member on our server!')
  .replaceAll('{user}',`<@${user.id}>`).replaceAll('{server}',member.guild?.name||'our server')
  .replaceAll('{count}',String(member.count||member.guild?.memberCount||0));
 const embed=new EmbedBuilder().setColor(cfg.color||'#09090B').setTitle(cfg.title||'Repscore.eu × WELCOME')
  .setDescription(text).setFooter({text:cfg.footer||'Repscore.eu'});
 if(cfg.thumbnail_enabled!==0 && user.displayAvatarURL) embed.setThumbnail(user.displayAvatarURL({size:256}));
 return embed;
}
async function modalSubmit(i){
 const id=i.customId;
 if(id.startsWith('mod:submit:')){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const action=id.split(':')[2],userId=i.fields.getTextInputValue('user').trim(),reason=i.fields.getTextInputValue('reason'),duration=i.fields.getTextInputValue('duration').trim();
  if(!/^\d{17,20}$/.test(userId))return i.reply({content:'Invalid Discord user ID.',ephemeral:true});
  let durationMs=null;
  if(action==='MUTE'){const m=duration.match(/^(\d+)(m|h|d)$/i);if(!m)return i.reply({content:'Duration format: 10m, 1h, 7d.',ephemeral:true});durationMs=Number(m[1])*({m:60000,h:3600000,d:86400000}[m[2].toLowerCase()]);if(durationMs>28*86400000)return i.reply({content:'Discord timeout maximum is 28 days.',ephemeral:true});}
  const target=await i.guild.members.fetch(userId).catch(()=>null);if(!target)return i.reply({content:'User not found in this server.',ephemeral:true});
  if(action==='MUTE')await target.timeout(durationMs,reason);
  if(action==='BAN')await i.guild.members.ban(userId,{reason});
  const r=db().prepare('INSERT INTO moderation_cases(guild_id,user_id,moderator_id,action,reason,duration_ms,active,created_at) VALUES(?,?,?,?,?,?,1,?)').run(i.guildId,userId,i.user.id,action,reason,durationMs,now());
  await publish(i,actionEmbed(action,userId,i.user.id,reason,r.lastInsertRowid,action==='MUTE'?duration:'N/A'),[userId]);
  return i.reply({content:`${action} recorded. Case #${r.lastInsertRowid}.`,ephemeral:true});
 }
 if(id==='mod:remove-submit'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const caseId=Number(i.fields.getTextInputValue('case')),reason=i.fields.getTextInputValue('reason');
  const c=db().prepare('SELECT * FROM moderation_cases WHERE id=? AND guild_id=? AND active=1').get(caseId,i.guildId);
  if(!c)return i.reply({content:'Active case not found.',ephemeral:true});
  if(c.action==='MUTE'){const m=await i.guild.members.fetch(c.user_id).catch(()=>null);if(m)await m.timeout(null,reason);}
  if(c.action==='BAN')await i.guild.members.unban(c.user_id,reason);
  db().prepare('UPDATE moderation_cases SET active=0,removed_at=?,removed_by=?,removal_reason=? WHERE id=?').run(now(),i.user.id,reason,caseId);
  await publish(i,new EmbedBuilder().setColor('#09090B').setTitle('REPSCORE.EU × MODERATION UPDATE').addFields(
   {name:'Action',value:`${c.action} REMOVED`},{name:'User',value:`<@${c.user_id}>`},{name:'Moderator',value:`<@${i.user.id}>`},
   {name:'{Powód usunięcia}',value:reason},{name:'Original Case ID',value:String(caseId)}).setFooter({text:'Repscore.eu'}));
  return i.reply({content:`Case #${caseId} removed; history retained.`,ephemeral:true});
 }
 if(id==='mod:history-submit'){
  const uid=i.fields.getTextInputValue('user').trim(),rows=db().prepare('SELECT * FROM moderation_cases WHERE guild_id=? AND user_id=? ORDER BY created_at DESC LIMIT 10').all(i.guildId,uid);
  return i.reply({embeds:[panelEmbed('Moderation history',rows.length?rows.map(c=>`#${c.id} ${c.action} · ${c.active?'ACTIVE':'REMOVED'} · ${c.reason}`).join('\\n'):'No cases found.')],ephemeral:true});
 }
 if(id.startsWith('verify:answer:')){
  const token=id.slice('verify:answer:'.length),c=challenges.get(token);challenges.delete(token);
  if(!c||c.userId!==i.user.id||c.expires<now())return i.reply({content:'Challenge expired. Click Verify for a new one.',ephemeral:true});
  const val=Number(i.fields.getTextInputValue('answer'));
  if(val!==c.answer)return i.reply({content:'Incorrect answer. Click Verify to try again.',ephemeral:true});
  const member=await i.guild.members.fetch(i.user.id);
  await member.roles.add(c.roleId,'Completed verification');
  return i.reply({content:'Verification successful. Role granted.',ephemeral:true});
 }
 if(id==='welcome:save'){
  if(!admin(i))return i.reply({content:'Brak uprawnień.',ephemeral:true});
  const title=i.fields.getTextInputValue('title'),description=i.fields.getTextInputValue('description'),color=i.fields.getTextInputValue('color'),footer=i.fields.getTextInputValue('footer');
  if(!/^#[0-9a-f]{6}$/i.test(color))return i.reply({content:'Color must be HEX, e.g. #09090B.',ephemeral:true});
  db().prepare('UPDATE welcome_configs SET title=?,description=?,color=?,footer=?,updated_at=? WHERE guild_id=?').run(title,description,color,footer,now(),i.guildId);
  return i.reply({content:'Welcome settings saved.',ephemeral:true});
 }
}
async function onMemberJoin(member){
 const cfg=db().prepare('SELECT * FROM welcome_configs WHERE guild_id=? AND enabled=1').get(member.guild.id);
 if(!cfg||!cfg.channel_id)return;
 const ch=await member.guild.channels.fetch(cfg.channel_id).catch(()=>null);
 if(!ch||!ch.isTextBased())return;
 const perms=ch.permissionsFor(member.guild.members.me);
 if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))return;
 await ch.send({embeds:[welcomeEmbed(cfg,{user:member.user,guild:member.guild,count:member.guild.memberCount})],allowedMentions:{users:[member.id]}});
}
module.exports={executeCommand,component,modalSubmit,onMemberJoin};
