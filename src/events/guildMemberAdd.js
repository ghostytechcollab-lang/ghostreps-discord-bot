'use strict';
const {onMemberJoin}=require('../services/communityFeatures');
const {logger}=require('../utils/logger');
module.exports={name:'guildMemberAdd',once:false,async execute(member){try{await onMemberJoin(member);}catch(err){logger.error('WELCOME','Failed to send welcome message',{guildId:member.guild.id,error:err.message});}}};
