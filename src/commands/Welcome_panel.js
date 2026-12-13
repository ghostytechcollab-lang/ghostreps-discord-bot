'use strict';
const {SlashCommandBuilder,ChannelType}=require('discord.js');
const features=require('../services/communityFeatures');
module.exports={data:new SlashCommandBuilder().setName('welcome_panel').setDescription('Configure automatic welcome messages').addChannelOption(o=>o.setName('channel').setDescription('Welcome channel').addChannelTypes(ChannelType.GuildText).setRequired(true)).addBooleanOption(o=>o.setName('enabled').setDescription('Enable automatic welcomes')),execute:features.executeCommand};