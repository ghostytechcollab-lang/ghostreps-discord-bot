'use strict';
const {SlashCommandBuilder}=require('discord.js');
const features=require('../services/communityFeatures');
module.exports={data:new SlashCommandBuilder().setName('moderation_panel').setDescription('Open the Repscore moderation panel'),execute:features.executeCommand};