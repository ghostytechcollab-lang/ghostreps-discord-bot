'use strict';
const {SlashCommandBuilder,ChannelType}=require('discord.js');
const features=require('../services/communityFeatures');
module.exports={data:new SlashCommandBuilder().setName('verify_panel').setDescription('Configure and publish verification').addChannelOption(o=>o.setName('channel').setDescription('Public verification channel').addChannelTypes(ChannelType.GuildText).setRequired(true)).addRoleOption(o=>o.setName('role').setDescription('Role granted after verification').setRequired(true)),execute:features.executeCommand};